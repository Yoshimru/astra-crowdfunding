const crypto = require("node:crypto");
const AppError = require("../errors/AppError");
const users = require("../repositories/userRepository");

function createCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function attachAuthContext(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = createCsrfToken();
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.currentUser = req.session.userId ? users.getUserById(req.session.userId) : null;

  if (req.session.userId && !res.locals.currentUser) delete req.session.userId;
  next();
}

function verifyCsrf(req, _res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();

  const supplied = Buffer.from(String(req.body?._csrf || ""));
  const expected = Buffer.from(String(req.session.csrfToken || ""));
  if (supplied.length === expected.length && supplied.length > 0 && crypto.timingSafeEqual(supplied, expected)) {
    return next();
  }

  return next(new AppError("Сессия формы устарела. Обновите страницу и попробуйте снова.", 403, "INVALID_CSRF"));
}

function requireAuth(req, res, next) {
  if (req.session.userId) return next();
  const nextPath = encodeURIComponent(req.originalUrl);
  return res.redirect(`/login?next=${nextPath}`);
}

function requireAdmin(req, res, next) {
  if (!res.locals.currentUser) {
    const nextPath = encodeURIComponent(req.originalUrl);
    return res.redirect(`/login?next=${nextPath}`);
  }
  if (res.locals.currentUser.role !== "admin") {
    return next(new AppError("Доступ разрешён только администраторами.", 403, "ADMIN_REQUIRED"));
  }
  return next();
}

function requireCreator(req, res, next) {
  if (!res.locals.currentUser) {
    const nextPath = encodeURIComponent(req.originalUrl);
    return res.redirect(`/login?next=${nextPath}`);
  }
  if (res.locals.currentUser.role !== "creator") {
    return next(new AppError("Запускать проекты могут только авторы.", 403, "CREATOR_REQUIRED"));
  }
  return next();
}

module.exports = { attachAuthContext, createCsrfToken, requireAdmin, requireAuth, requireCreator, verifyCsrf };
