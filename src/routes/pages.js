const express = require("express");
const repository = require("../repositories/projectRepository");
const users = require("../repositories/userRepository");
const { requireAuth, requireCreator } = require("../middleware/auth");
const { slugify } = require("../utils/formatters");
const { assertImageFile, removeImage, storeImage } = require("../utils/imageUploads");

const router = express.Router();

router.get("/", (_req, res) => {
  res.render("pages/home", {
    title: "Идеи начинаются здесь",
    description: "ASTRA — платформа для независимых игр, искусства, дизайна, комиксов, кино, настольных игр и других творческих проектов.",
    pageClass: "home-page",
  });
});

router.get("/categories", (_req, res) => {
  res.render("pages/categories", {
    title: "Направления",
    description: "Исследуйте независимые игры, искусство, дизайн, комиксы, кино, настольные игры и другие творческие направления.",
    categories: repository.getCategories(),
    featuredProject: repository.getFeaturedProject(),
  });
});

router.get("/about", (_req, res) => {
  res.render("pages/about", {
    title: "О платформе",
    description: "ASTRA объединяет независимых авторов и людей, готовых поддержать творческие проекты.",
    stats: repository.getPlatformStats(),
    categories: repository.getCategories(),
  });
});

function renderProfile(req, res, {
  fieldErrors = {},
  displayName = res.locals.currentUser.display_name,
  creatorErrors = {},
  creatorValues = {
    specialization: res.locals.currentUser.creator_specialization,
    bio: res.locals.currentUser.creator_bio,
    portfolioUrl: res.locals.currentUser.creator_portfolio_url,
  },
} = {}) {
  const projects = repository.getProjectsByOwner(req.session.userId);
  const projectStats = projects.reduce((totals, project) => ({
    projects_count: totals.projects_count + 1,
    pledged_total: totals.pledged_total + project.pledged_amount,
  }), { projects_count: 0, pledged_total: 0 });
  const stats = {
    ...projectStats,
    contributions_count: repository.countUserContributions(req.session.userId),
  };
  const createdAt = new Date(`${res.locals.currentUser.created_at.replace(" ", "T")}Z`);

  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  return res.render("pages/profile", {
    title: "Личный профиль",
    description: "Ваше пространство в ASTRA: профиль, собственные проекты и их сборы.",
    projects,
    stats,
    fieldErrors,
    creatorErrors,
    creatorValues,
    displayName,
    updated: req.query.updated === "1",
    creatorApproved: req.query.creator === "1",
    joinedAt: createdAt.toISOString(),
    joinedLabel: new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" }).format(createdAt),
  });
}

router.get("/profile", requireAuth, (req, res) => renderProfile(req, res));

router.post("/profile", requireAuth, (req, res) => {
  const displayName = String(req.body.displayName || "").trim();
  if (displayName.length < 2 || displayName.length > 50) {
    res.status(422);
    return renderProfile(req, res, { displayName, fieldErrors: { displayName: "Имя должно содержать от 2 до 50 символов." } });
  }

  users.updateDisplayName(req.session.userId, displayName);
  return res.redirect(303, "/profile?updated=1#account");
});

router.post("/profile/creator", requireAuth, (req, res) => {
  if (res.locals.currentUser.role !== "user") {
    return res.status(403).send("Подать заявку может участник платформы.");
  }

  const creatorValues = {
    specialization: String(req.body.specialization || "").trim(),
    bio: String(req.body.bio || "").trim(),
    portfolioUrl: String(req.body.portfolioUrl || "").trim(),
  };
  const creatorErrors = {};
  if (creatorValues.specialization.length < 2 || creatorValues.specialization.length > 80) {
    creatorErrors.creatorSpecialization = "Укажите направление работы (от 2 до 80 символов).";
  }
  if (creatorValues.bio.length < 50 || creatorValues.bio.length > 1000) {
    creatorErrors.creatorBio = "Расскажите о себе и своих проектах (от 50 до 1000 символов).";
  }
  if (creatorValues.portfolioUrl && (
    creatorValues.portfolioUrl.length > 500 || !/^https:\/\/[^\s]+$/i.test(creatorValues.portfolioUrl)
  )) {
    creatorErrors.creatorPortfolio = "Укажите корректную ссылку, начинающуюся с https://.";
  }
  creatorValues.confirmCreator = String(req.body.confirmCreator || "");
  if (creatorValues.confirmCreator !== "yes") creatorErrors.confirmCreator = "Подтвердите достоверность информации и правила публикации.";
  if (Object.keys(creatorErrors).length) {
    res.status(422);
    return renderProfile(req, res, { creatorErrors, creatorValues });
  }

  if (!users.applyForCreator(req.session.userId, creatorValues)) {
    return res.status(409).send("Не удалось выдать роль автора для этого аккаунта.");
  }
  return res.redirect(303, "/profile?creator=1#creator-application");
});

router.get("/developers/create", requireCreator, (_req, res) => {
  res.render("pages/create-project", {
    title: "Запустить проект",
    description: "Расскажите сообществу ASTRA о своей идее.",
    categories: repository.getCategories(),
    errors: [],
    values: {},
  });
});

router.post("/developers/create", requireCreator, async (req, res, next) => {
  const uploadedImages = req.files || [];
  const coverFile = uploadedImages.find((file) => file.fieldname === "coverFile");
  if (uploadedImages.some((file) => file.fieldname !== "coverFile") || uploadedImages.length > 1) {
    return res.status(422).send("Недопустимое поле загрузки файла.");
  }
  try {
    if (coverFile) assertImageFile(coverFile);
  } catch (error) {
    return next(error);
  }
  const values = {
    title: String(req.body.title || "").trim(),
    subtitle: String(req.body.subtitle || "").trim(),
    excerpt: String(req.body.excerpt || "").trim(),
    description: String(req.body.description || "").trim(),
    platform: String(req.body.platform || "Не указан").trim(),
    categoryId: Number.parseInt(req.body.categoryId, 10),
    goalAmount: Number.parseInt(req.body.goalAmount, 10),
    imageUrl: String(req.body.imageUrl || "").trim(),
  };
  const categories = repository.getCategories();
  const errors = [];

  if (values.title.length < 3 || values.title.length > 80) errors.push("Название должно содержать от 3 до 80 символов.");
  if (values.excerpt.length < 20 || values.excerpt.length > 220) errors.push("Краткое описание должно содержать от 20 до 220 символов.");
  if (values.description.length < 60 || values.description.length > 3000) errors.push("Полное описание должно содержать от 60 до 3000 символов.");
  if (!categories.some((category) => category.id === values.categoryId)) errors.push("Выберите существующую категорию.");
  if (!Number.isInteger(values.goalAmount) || values.goalAmount < 50_000 || values.goalAmount > 100_000_000) errors.push("Цель сбора должна быть от 50 000 до 100 000 000 ₽.");
  if (!coverFile && values.imageUrl && !/^https:\/\//i.test(values.imageUrl)) errors.push("Ссылка на изображение должна начинаться с https://");

  if (errors.length) {
    return res.status(422).render("pages/create-project", {
      title: "Запустить проект",
      description: "Расскажите сообществу ASTRA о своей идее.",
      categories,
      errors,
      values,
    });
  }

  const creativeCategories = ["art", "design", "comics", "film", "board-games", "music", "publishing", "technology"];
  const selectedCategory = categories.find((category) => category.id === values.categoryId);
  const fallbackImage = creativeCategories.includes(selectedCategory.slug)
    ? "/images/creative-placeholder"
    : "/images/game-art/optimized/fortress-city.webp";
  const slug = repository.getUniqueSlug(slugify(values.title));
  let uploadedFilename;
  try {
    let imageUrl = values.imageUrl || fallbackImage;
    if (coverFile) {
      const storedImage = await storeImage(coverFile);
      uploadedFilename = storedImage.filename;
      imageUrl = storedImage.url;
    }
    const project = repository.createProject({
      ...values,
      slug,
      subtitle: values.subtitle || "Новый мир начинается здесь",
      imageUrl,
      heroImageUrl: imageUrl,
      ownerId: req.session.userId,
    });
    return res.redirect(303, `/projects/${project.slug}?created=1`);
  } catch (error) {
    if (uploadedFilename) await removeImage(uploadedFilename);
    return next(error);
  }
});

module.exports = router;
