const express = require("express");
const AppError = require("../errors/AppError");
const repository = require("../repositories/projectRepository");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.get("/", (req, res) => {
  const filters = {
    query: String(req.query.q || "").slice(0, 100),
    category: String(req.query.category || "").slice(0, 40),
    sort: String(req.query.sort || "recommended").slice(0, 20),
  };
  const pageSize = 9;
  const requestedPage = Number(req.query.page);
  const totalItems = repository.countProjects(filters);
  const totalPages = Math.ceil(totalItems / pageSize);
  const currentPage = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, Math.max(totalPages, 1))
    : 1;

  res.render("pages/projects", {
    title: filters.query ? `Поиск: ${filters.query}` : "Проекты",
    description: "Исследуйте независимые игры, искусство, комиксы, кино, настольные игры и поддержите авторские проекты.",
    projects: repository.listProjects({ ...filters, limit: pageSize, offset: (currentPage - 1) * pageSize }),
    categories: repository.getCategories(),
    filters,
    pagination: { currentPage, totalPages, totalItems },
  });
});

router.get("/:slug", (req, res, next) => {
  const project = repository.getProjectBySlug(req.params.slug);
  if (!project) return next(new AppError("Проект не найден.", 404, "PROJECT_NOT_FOUND"));

  return res.render("pages/project-detail", {
    title: project.title,
    description: project.excerpt,
    project,
    created: req.query.created === "1",
    backed: req.query.backed === "1",
  });
});

router.post("/:slug/back", requireAuth, (req, res, next) => {
  const project = repository.getProjectBySlug(req.params.slug);
  if (!project) return next(new AppError("Проект не найден.", 404, "PROJECT_NOT_FOUND"));

  const amount = Number.parseInt(req.body.amount, 10);
  const allowedAmounts = project.rewards.map((reward) => reward.amount);
  if (!allowedAmounts.includes(amount)) {
    return next(new AppError("Выберите доступный уровень поддержки.", 422, "INVALID_REWARD"));
  }

  if (!repository.backProject(project.id, req.session.userId, amount)) {
    return next(new AppError("Сбор для этого проекта уже завершён.", 409, "PROJECT_CLOSED"));
  }

  return res.redirect(303, `/projects/${project.slug}?backed=1`);
});

module.exports = router;
