const express = require("express");
const repository = require("../repositories/projectRepository");
const users = require("../repositories/userRepository");
const { requireAuth, requireCreator } = require("../middleware/auth");
const { slugify } = require("../utils/formatters");
const { assertImageFile, removeImage, storeImage } = require("../utils/imageUploads");

const router = express.Router();
const MAX_STUDIO_REWARDS = 15;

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

function readStudioRewards(body, fieldErrors) {
  const rowsByIndex = new Map();
  for (const [name, value] of Object.entries(body)) {
    if (!name.startsWith("reward-")) continue;
    const field = /^reward-(0|[1-9]\d*)-(title|amount|description|estimated_delivery)$/.exec(name);
    if (!field || typeof value !== "string") {
      fieldErrors["studio-rewards"] = "Не удалось прочитать поля наград. Проверьте их и повторите отправку.";
      continue;
    }
    const index = Number(field[1]);
    if (index >= MAX_STUDIO_REWARDS) {
      fieldErrors["studio-rewards"] = `Можно добавить не более ${MAX_STUDIO_REWARDS} наград.`;
      continue;
    }
    if (!rowsByIndex.has(index)) {
      rowsByIndex.set(index, { index, title: "", amount: "", description: "", estimated_delivery: "" });
    }
    rowsByIndex.get(index)[field[2]] = value.trim();
  }

  const rewardRows = [...rowsByIndex.values()];
  const rewards = [];
  for (const { index, title, amount, description, estimated_delivery } of rewardRows) {
    if (!title && !amount && !description && !estimated_delivery) continue;

    const prefix = `reward-${index}`;
    const contribution = Number(amount);
    if (!title || title.length > 100) fieldErrors[`${prefix}-title`] = "Укажите название награды (до 100 символов).";
    if (!/^\d{1,9}$/.test(amount) || contribution < 1 || contribution > 100_000_000) {
      fieldErrors[`${prefix}-amount`] = "Укажите целую сумму награды от 1 до 100 000 000 ₽.";
    }
    if (!description || description.length > 1000) fieldErrors[`${prefix}-description`] = "Опишите награду (до 1000 символов).";
    if (!estimated_delivery || estimated_delivery.length > 100) fieldErrors[`${prefix}-estimated_delivery`] = "Укажите срок доставки награды (до 100 символов).";
    rewards.push({ title, amount: contribution, description, estimated_delivery });
  }
  return { rewardRows, rewards };
}

function renderCreateProject(res, {
  categories = repository.getCategories(), fieldErrors = {}, values = {}, rewardRows = [], reselectCover = false,
} = {}) {
  res.set("Cache-Control", "no-store");
  return res.render("pages/create-project", {
    title: "Запустить проект",
    description: "Расскажите сообществу ASTRA о своей идее.",
    categories,
    fieldErrors,
    values,
    rewardRows,
    rewardLimit: MAX_STUDIO_REWARDS,
    reselectCover,
  });
}

router.get("/developers/create", requireCreator, (_req, res) => renderCreateProject(res));

router.post("/developers/create", requireCreator, async (req, res, next) => {
  const values = {
    title: String(req.body.title || "").trim(),
    subtitle: String(req.body.subtitle || "").trim(),
    categoryId: String(req.body.categoryId || ""),
    platform: String(req.body.platform || "").trim(),
    excerpt: String(req.body.excerpt || "").trim(),
    description: String(req.body.description || "").trim(),
    goalAmount: String(req.body.goalAmount || "").trim(),
    imageUrl: String(req.body.imageUrl || "").trim(),
  };
  const categories = repository.getCategories();
  const selectedCategory = /^\d+$/.test(values.categoryId) && categories.find((category) => category.id === Number(values.categoryId));
  const goalAmount = Number(values.goalAmount);
  const fieldErrors = {};

  if (values.title.length < 3 || values.title.length > 80) fieldErrors.title = "Название должно содержать от 3 до 80 символов.";
  if (values.subtitle.length > 120) fieldErrors.subtitle = "Слоган должен содержать не более 120 символов.";
  if (!selectedCategory) fieldErrors.categoryId = "Выберите направление проекта.";
  if (values.excerpt.length < 20 || values.excerpt.length > 220) fieldErrors.excerpt = "Описание для карточки должно содержать от 20 до 220 символов.";
  if (values.description.length < 60 || values.description.length > 3000) fieldErrors.description = "Полное описание должно содержать от 60 до 3000 символов.";
  if (!/^\d+$/.test(values.goalAmount) || goalAmount < 50_000 || goalAmount > 100_000_000) {
    fieldErrors.goalAmount = "Укажите целую сумму от 50 000 до 100 000 000 ₽.";
  }
  const { rewardRows, rewards } = readStudioRewards(req.body, fieldErrors);

  const uploadedImages = req.files || [];
  const coverFile = uploadedImages.find((file) => file.fieldname === "coverFile");
  if (uploadedImages.length > 1 || (uploadedImages.length && !coverFile)) {
    fieldErrors.coverFile = "Выберите один файл для обложки.";
  } else if (coverFile) {
    try {
      assertImageFile(coverFile);
    } catch (error) {
      if (error.code !== "INVALID_IMAGE_CONTENT") return next(error);
      fieldErrors.coverFile = error.message;
    }
  }

  let imageUrl;
  if (!coverFile && values.imageUrl) {
    if (!/^https:\/\/\S+$/i.test(values.imageUrl) || !URL.canParse(values.imageUrl)) {
      fieldErrors.imageUrl = "Укажите корректную ссылку на изображение, начинающуюся с https://.";
    } else {
      imageUrl = new URL(values.imageUrl).href.replaceAll("'", "%27");
    }
  }

  if (Object.keys(fieldErrors).length) {
    return renderCreateProject(res.status(422), { categories, fieldErrors, values, rewardRows, reselectCover: Boolean(coverFile) });
  }

  const creativeCategories = ["art", "design", "comics", "film", "board-games", "music", "publishing", "technology"];
  const fallbackImage = creativeCategories.includes(selectedCategory.slug)
    ? "/images/creative-placeholder"
    : "/images/game-art/optimized/fortress-city.webp";
  const slug = repository.getUniqueSlug(slugify(values.title));
  let uploadedFilename;
  try {
    imageUrl ||= fallbackImage;
    if (coverFile) {
      const storedImage = await storeImage(coverFile);
      uploadedFilename = storedImage.filename;
      imageUrl = storedImage.url;
    }
    const project = repository.createProject({
      ...values,
      slug,
      categoryId: selectedCategory.id,
      goalAmount,
      subtitle: values.subtitle || "Новый мир начинается здесь",
      platform: values.platform || "Не указан",
      imageUrl,
      heroImageUrl: imageUrl,
      ownerId: req.session.userId,
      rewards,
    });
    return res.redirect(303, `/projects/${project.slug}?created=1`);
  } catch (error) {
    if (uploadedFilename) await removeImage(uploadedFilename);
    return next(error);
  }
});

module.exports = router;
