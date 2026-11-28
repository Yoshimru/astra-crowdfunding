const express = require("express");
const { createHmac, randomBytes, randomUUID, timingSafeEqual } = require("node:crypto");
const AppError = require("../errors/AppError");
const repository = require("../repositories/projectRepository");
const updatesRepository = require("../repositories/projectUpdateRepository");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const paymentIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const quoteSecret = process.env.SESSION_SECRET || randomBytes(32);
const updateDateFormatter = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });
const updateLimits = { title: 100, body: 3000 };

function positiveInteger(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function isPaymentId(value) {
  return typeof value === "string" && paymentIdPattern.test(value);
}

function signQuote(sessionId, projectId, rewardId, amount, paymentId) {
  return createHmac("sha256", quoteSecret)
    .update(JSON.stringify(["astra-demo-checkout-v1", sessionId, projectId, rewardId, amount, paymentId]))
    .digest("hex");
}

function matchesQuote(signature, expected) {
  return typeof signature === "string" && /^[0-9a-f]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"));
}

function privatePage(_req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  next();
}

function renderCheckout(res, project, { reward = null, quote = null, payment = null, error = "", existingPaymentId = null } = {}) {
  return res.render("pages/project-checkout", {
    title: payment ? "Демо-оплата прошла" : existingPaymentId ? "Награда уже оформлена" : "Демо-оплата",
    description: "Тестовый вклад в проект ASTRA. Реальные деньги не списываются.",
    project,
    reward,
    quote,
    payment,
    error,
    existingPaymentId,
  });
}

function rewardAlreadyPurchased(res, project, paymentId) {
  return renderCheckout(res.status(409), project, {
    error: "Эта награда уже оформлена на ваш аккаунт. Повторный вклад не добавлен.",
    existingPaymentId: paymentId,
  });
}

function loadProject(req, res, next) {
  const project = repository.getProjectBySlug(req.params.slug);
  if (!project) return next(new AppError("Проект не найден.", 404, "PROJECT_NOT_FOUND"));
  res.locals.project = project;
  return next();
}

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

function canPublishUpdate(project, user) {
  return Boolean(user && user.id === project.owner_id && ["creator", "admin"].includes(user.role) && project.status !== "draft");
}

function renderProject(req, res, { updateValues = {}, updateErrors = {} } = {}) {
  const { project } = res.locals;
  const userId = req.session.userId;
  if (userId) res.set("Cache-Control", "private, no-store");
  const updates = project.status === "draft" ? null : updatesRepository.getUpdatePage(project.id, positiveInteger(req.query.updatesPage) || 1);
  return res.render("pages/project-detail", {
    title: project.title,
    description: project.excerpt,
    project,
    created: req.query.created === "1",
    canBack: repository.isFundingOpen(project),
    purchasedRewards: userId ? repository.getDemoRewardPurchases(project.id, userId) : new Map(),
    updates,
    canWriteUpdate: canPublishUpdate(project, res.locals.currentUser),
    updateValues,
    updateErrors,
    updateLimits,
    updateDateFormatter,
  });
}

router.get("/:slug", loadProject, (req, res) => renderProject(req, res));

router.post("/:slug/updates", privatePage, loadProject, (req, res, next) => {
  const { project, currentUser } = res.locals;
  const forbidden = () => next(new AppError("Публиковать обновления может только автор этого проекта. Проект не должен быть черновиком.", 403, "PROJECT_UPDATE_FORBIDDEN"));
  if (!canPublishUpdate(project, currentUser)) return forbidden();

  const title = typeof req.body?.updateTitle === "string" ? req.body.updateTitle.trim() : "";
  const body = typeof req.body?.updateBody === "string" ? req.body.updateBody.replace(/\r\n?/g, "\n").trim() : "";
  const updateErrors = {};
  if (!title || title.length > updateLimits.title || /[\r\n\0]/.test(title)) {
    updateErrors.updateTitle = `Введите заголовок в одну строку (до ${updateLimits.title} символов).`;
  }
  if (!body || body.length > updateLimits.body || body.includes("\0")) {
    updateErrors.updateBody = `Введите текст обновления (до ${updateLimits.body} символов).`;
  }
  if (Object.keys(updateErrors).length) return renderProject(req, res.status(422), { updateValues: { title, body }, updateErrors });

  const entry = updatesRepository.publishUpdate({ projectId: project.id, authorId: currentUser.id, title, body });
  if (!entry) return forbidden();
  return res.redirect(303, `/projects/${project.slug}#update-${entry.id}`);
});

router.get("/:slug/checkout", privatePage, requireAuth, loadProject, (req, res) => {
  const { project } = res.locals;
  const rewardId = positiveInteger(req.query.reward);
  if (rewardId) {
    const existingPaymentId = repository.getDemoRewardPurchase(project.id, req.session.userId, rewardId);
    if (existingPaymentId) return rewardAlreadyPurchased(res, project, existingPaymentId);
  }
  if (!repository.isFundingOpen(project)) {
    return renderCheckout(res.status(409), project, { error: "Этот проект больше не принимает вклады." });
  }

  const reward = project.rewards.find(({ id }) => id === rewardId);
  if (!reward) {
    return renderCheckout(res.status(422), project, { error: "Выберите доступную награду на странице проекта." });
  }

  const paymentId = randomUUID();
  const signature = signQuote(req.sessionID, project.id, reward.id, reward.amount, paymentId);
  return renderCheckout(res, project, { reward, quote: { paymentId, signature } });
});

router.post("/:slug/checkout", privatePage, requireAuth, loadProject, (req, res) => {
  const { project } = res.locals;
  const { paymentId, signature } = req.body;
  const rewardId = positiveInteger(req.body.rewardId);
  const quotedAmount = positiveInteger(req.body.quotedAmount);
  if (!isPaymentId(paymentId) || !rewardId || !quotedAmount ||
      !matchesQuote(signature, signQuote(req.sessionID, project.id, rewardId, quotedAmount, paymentId))) {
    return renderCheckout(res.status(422), project, { error: "Не удалось подтвердить вклад. Откройте награду заново." });
  }

  const result = repository.completeDemoPayment({ projectId: project.id, userId: req.session.userId, rewardId, quotedAmount, paymentId });
  if (result === "already_purchased") {
    return rewardAlreadyPurchased(res, project, repository.getDemoRewardPurchase(project.id, req.session.userId, rewardId));
  }
  if (result === "closed") {
    return renderCheckout(res.status(409), project, { error: "Этот проект больше не принимает вклады." });
  }
  if (result === "reward_changed") {
    return renderCheckout(res.status(409), project, { error: "Награда изменилась или стала недоступна. Выберите её заново на странице проекта." });
  }
  return res.redirect(303, `/projects/${project.slug}/checkout/${paymentId}`);
});

router.get("/:slug/checkout/:paymentId", privatePage, requireAuth, loadProject, (req, res, next) => {
  const { project } = res.locals;
  const { paymentId } = req.params;
  const payment = isPaymentId(paymentId) && repository.getDemoPayment(project.id, req.session.userId, paymentId);
  if (!payment) return next(new AppError("Подтверждение демо-оплаты не найдено.", 404, "DEMO_PAYMENT_NOT_FOUND"));

  return renderCheckout(res, project, { payment });
});

module.exports = router;
