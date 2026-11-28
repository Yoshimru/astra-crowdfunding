const express = require("express");
const bcrypt = require("bcryptjs");
const projects = require("../repositories/projectRepository");
const users = require("../repositories/userRepository");
const { requireAdmin } = require("../middleware/auth");
const { assertImageFile, removeImage, storeImage } = require("../utils/imageUploads");

const router = express.Router();
const validRoles = ["user", "creator", "admin"];
const validStatuses = ["draft", "active", "funded", "closed"];
const adminPageSize = 10;

router.use(requireAdmin);

function renderAdmin(req, res, view) {
  const usersSearch = String(req.query.usersSearch || "").trim().slice(0, 100);
  const projectsSearch = String(req.query.projectsSearch || "").trim().slice(0, 100);
  const usersTotal = users.countUsers(usersSearch);
  const projectsTotal = projects.countAllProjects(projectsSearch);
  const usersTotalPages = Math.max(1, Math.ceil(usersTotal / adminPageSize));
  const projectsTotalPages = Math.max(1, Math.ceil(projectsTotal / adminPageSize));
  const requestedUsersPage = Number.parseInt(req.query.usersPage, 10) || 1;
  const requestedProjectsPage = Number.parseInt(req.query.projectsPage, 10) || 1;
  const usersPage = Math.min(Math.max(1, requestedUsersPage), usersTotalPages);
  const projectsPage = Math.min(Math.max(1, requestedProjectsPage), projectsTotalPages);
  const projectRows = projects.listProjectsPage({
    query: projectsSearch,
    limit: adminPageSize,
    offset: (projectsPage - 1) * adminPageSize,
  });
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  return res.render(view, {
    title: "Админ-панель",
    description: "Управление пользователями и проектами платформы ASTRA.",
    users: users.listUsersPage({ query: usersSearch, limit: adminPageSize, offset: (usersPage - 1) * adminPageSize }),
    projects: projectRows.map((project) => projects.getProjectById(project.id)),
    allUsers: users.listUsers(),
    categories: projects.getCategories(),
    usersSearch,
    projectsSearch,
    usersPage,
    projectsPage,
    usersTotal,
    projectsTotal,
    usersTotalPages,
    projectsTotalPages,
  });
}

function badRequest(res, message, status = 422) {
  return res.status(status).json({ error: message });
}

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function validImageUrl(value) {
  return !value || /^https:\/\//i.test(value) || /^\/(?:images|uploads)\/[a-z0-9/_-]+(?:\.[a-z0-9]+)?$/i.test(value);
}

router.get("/", (req, res) => renderAdmin(req, res, "pages/admin"));
router.get("/fragment", (req, res) => renderAdmin(req, res, "partials/admin-content"));

router.post("/projects/:id/status", (req, res) => {
  const id = positiveId(req.params.id);
  const status = String(req.body.status || "");
  if (!id || !validStatuses.includes(status)) return badRequest(res, "Некорректный проект или статус.");
  if (!projects.updateProjectStatus(id, status)) return badRequest(res, "Проект не найден.", 404);
  return res.json({ ok: true });
});

router.post("/projects/:id/featured", (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !projects.setProjectFeatured(id, req.body.featured === "1")) {
    return badRequest(res, "Проект не найден.", 404);
  }
  return res.json({ ok: true });
});

router.post("/projects/:id/delete", (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !projects.deleteProject(id)) return badRequest(res, "Проект не найден.", 404);
  return res.json({ ok: true });
});

router.post("/projects/:id/edit", async (req, res, next) => {
  const id = positiveId(req.params.id);
  const currentProject = id ? projects.getProjectById(id) : null;
  const categoryId = Number(req.body.categoryId);
  const daysLeft = Number(req.body.daysLeft);
  const ownerId = req.body.ownerId ? positiveId(req.body.ownerId) : null;
  const files = req.files || [];
  const coverFile = files.find((file) => file.fieldname === "coverFile");
  const heroFile = files.find((file) => file.fieldname === "heroFile");
  if (
    files.some((file) => !["coverFile", "heroFile"].includes(file.fieldname)) ||
    files.filter((file) => file.fieldname === "coverFile").length > 1 ||
    files.filter((file) => file.fieldname === "heroFile").length > 1
  ) return badRequest(res, "Недопустимое поле загрузки файла.");
  try {
    if (coverFile) assertImageFile(coverFile);
    if (heroFile) assertImageFile(heroFile);
  } catch (error) {
    return next(error);
  }
  let rewards;
  try {
    rewards = JSON.parse(String(req.body.rewards || ""));
  } catch {
    return badRequest(res, "Награды должны быть записаны в корректном формате JSON.");
  }
  const data = {
    categoryId,
    slug: String(req.body.slug || "").trim(),
    title: String(req.body.title || "").trim(),
    subtitle: String(req.body.subtitle || "").trim(),
    excerpt: String(req.body.excerpt || "").trim(),
    description: String(req.body.description || "").trim(),
    platform: String(req.body.platform || "").trim(),
    imageUrl: String(req.body.imageUrl || "").trim(),
    heroImageUrl: String(req.body.heroImageUrl || "").trim(),
    daysLeft,
    status: String(req.body.status || ""),
    featured: req.body.featured === "1",
    ownerId,
    rewards,
  };
  const categoryExists = projects.getCategories().some((category) => category.id === categoryId);
  if (!id || !currentProject) return badRequest(res, "Проект не найден.", 404);
  if (!categoryExists) return badRequest(res, "Выберите существующую категорию.");
  if (!data.title || data.title.length > 80) return badRequest(res, "Название должно содержать от 1 до 80 символов.");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug) || data.slug.length > 100) return badRequest(res, "Введите корректный URL-псевдоним проекта.");
  if (data.subtitle.length > 160 || data.excerpt.length < 20 || data.excerpt.length > 220) return badRequest(res, "Проверьте подзаголовок и краткое описание проекта.");
  if (data.description.length < 20 || data.description.length > 10000) return badRequest(res, "Полное описание должно содержать от 20 до 10 000 символов.");
  if (!data.platform || data.platform.length > 100) return badRequest(res, "Укажите платформу (до 100 символов).");
  if (!validImageUrl(data.imageUrl) || !validImageUrl(data.heroImageUrl)) return badRequest(res, "Изображения должны быть ссылками https:// или путями /images/ либо /uploads/.");
  if (!Number.isSafeInteger(daysLeft) || daysLeft < 0 || daysLeft > 3650) return badRequest(res, "Остаток дней должен быть от 0 до 3650.");
  if (!validStatuses.includes(data.status)) return badRequest(res, "Выберите допустимый статус проекта.");
  if (req.body.ownerId && (!ownerId || !users.getUserById(ownerId))) return badRequest(res, "Выберите существующего автора.");
  if (!Array.isArray(rewards) || rewards.length < 1 || rewards.length > 20) return badRequest(res, "Укажите от 1 до 20 уровней наград.");
  const availableRewardIds = new Set(currentProject.rewards.map(({ id: rewardId }) => rewardId));
  for (const reward of rewards) {
    if (!reward || typeof reward !== "object" || Array.isArray(reward)) return badRequest(res, "Проверьте формат наград.");
    if (reward.id != null) {
      reward.id = positiveId(reward.id);
      if (!availableRewardIds.delete(reward.id)) return badRequest(res, "Проверьте идентификаторы наград этого проекта.");
    }
    if (!Number.isSafeInteger(Number(reward.amount)) || Number(reward.amount) < 1 || Number(reward.amount) > 100_000_000) {
      return badRequest(res, "Сумма награды должна быть от 1 до 100 000 000 ₽.");
    }
    if (typeof reward.title !== "string" || !reward.title.trim() || reward.title.trim().length > 100) return badRequest(res, "Название награды обязательно и не должно превышать 100 символов.");
    if (typeof reward.description !== "string" || !reward.description.trim() || reward.description.trim().length > 1000) return badRequest(res, "Описание награды обязательно и не должно превышать 1000 символов.");
    if (typeof reward.estimated_delivery !== "string" || !reward.estimated_delivery.trim() || reward.estimated_delivery.trim().length > 100) return badRequest(res, "Укажите срок доставки награды (до 100 символов).");
    reward.amount = Number(reward.amount);
    reward.title = reward.title.trim();
    reward.description = reward.description.trim();
    reward.estimated_delivery = reward.estimated_delivery.trim();
  }

  const savedImages = [];
  try {
    if (coverFile) {
      const saved = await storeImage(coverFile);
      savedImages.push(saved.filename);
      data.imageUrl = saved.url;
    }
    if (heroFile) {
      const saved = await storeImage(heroFile);
      savedImages.push(saved.filename);
      data.heroImageUrl = saved.url;
    }
    const updatedProject = projects.updateProject(id, data);
    if (!updatedProject) {
      await Promise.all(savedImages.map(removeImage));
      return badRequest(res, "Проект не найден.", 404);
    }
    return res.json({ ok: true });
  } catch (error) {
    await Promise.all(savedImages.map(removeImage));
    if (error.code === "REWARDS_CHANGED") return badRequest(res, error.message, 409);
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") return badRequest(res, "Такой URL-псевдоним уже используется.", 409);
    return next(error);
  }
});

router.post("/users/:id/edit", async (req, res, next) => {
  const id = positiveId(req.params.id);
  const displayName = String(req.body.displayName || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const role = String(req.body.role || "");
  const user = id ? users.getUserById(id) : null;

  if (!user) return badRequest(res, "Пользователь не найден.", 404);
  if (displayName.length < 2 || displayName.length > 50) return badRequest(res, "Ник должен содержать от 2 до 50 символов.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return badRequest(res, "Введите корректный email.");
  if (!validRoles.includes(role)) return badRequest(res, "Выберите допустимую роль.");
  if (id === req.session.userId && role !== "admin") return badRequest(res, "Нельзя снять роль администратора со своего аккаунта.");
  if (password && (password.length < 8 || password.length > 72 || !/[a-zа-я]/i.test(password) || !/\d/.test(password))) {
    return badRequest(res, "Пароль должен содержать 8–72 символа, буквы и хотя бы одну цифру.");
  }

  try {
    const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
    users.updateProfile(id, { displayName, email, passwordHash, role });
    return res.json({ ok: true });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") return badRequest(res, "Аккаунт с таким email уже существует.", 409);
    return next(error);
  }
});

router.post("/users/:id/delete", (req, res) => {
  const userId = positiveId(req.params.id);
  if (userId === req.session.userId) return badRequest(res, "Нельзя удалить собственный аккаунт администратора.");
  if (!userId || !users.deleteUser(userId)) return badRequest(res, "Пользователь не найден.", 404);
  return res.json({ ok: true });
});

module.exports = router;
