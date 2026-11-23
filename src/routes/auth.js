const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit } = require("express-rate-limit");
const AppError = require("../errors/AppError");
const users = require("../repositories/userRepository");
const { createCsrfToken } = require("../middleware/auth");

const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError("Слишком много попыток. Подождите 15 минут.", 429, "AUTH_RATE_LIMIT")),
});

function safeNext(value, fallback = "/profile") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback;

  const nextUrl = new URL(value, "http://astra.local");
  const pathname = nextUrl.pathname.toLowerCase().replace(/\/+$/, "");
  if (nextUrl.origin !== "http://astra.local" || ["/login", "/register", "/logout"].includes(pathname)) return fallback;
  return `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
}

function establishSession(req, res, userId, nextPath, next) {
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.userId = userId;
    req.session.csrfToken = createCsrfToken();
    return req.session.save((saveError) => {
      if (saveError) return next(saveError);
      return res.redirect(303, nextPath);
    });
  });
}

router.get("/register", (req, res) => {
  if (req.session.userId) return res.redirect(safeNext(req.query.next));
  return res.render("pages/register", {
    title: "Регистрация",
    description: "Создайте аккаунт ASTRA, чтобы поддерживать творческие проекты и публиковать собственные идеи.",
    errors: [],
    fieldErrors: {},
    values: {},
    nextPath: safeNext(req.query.next),
  });
});

router.post("/register", authLimiter, async (req, res, next) => {
  try {
    const values = {
      displayName: String(req.body.displayName || "").trim(),
      email: String(req.body.email || "").trim().toLowerCase(),
    };
    const password = String(req.body.password || "");
    const passwordConfirm = String(req.body.passwordConfirm || "");
    const nextPath = safeNext(req.body.next);
    const fieldErrors = {};

    if (values.displayName.length < 2 || values.displayName.length > 50) fieldErrors.displayName = "Имя должно содержать от 2 до 50 символов.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || values.email.length > 254) fieldErrors.email = "Введите корректный email.";
    if (password.length < 8 || password.length > 72 || !/[a-zа-я]/i.test(password) || !/\d/.test(password)) fieldErrors.password = "Пароль должен содержать 8–72 символа, буквы и хотя бы одну цифру.";
    if (password !== passwordConfirm) fieldErrors.passwordConfirm = "Пароли не совпадают.";
    if (!fieldErrors.email && users.getUserWithPasswordByEmail(values.email)) fieldErrors.email = "Аккаунт с таким email уже существует.";
    const errors = Object.values(fieldErrors);

    if (errors.length) {
      return res.status(422).render("pages/register", {
        title: "Регистрация",
        description: "Создайте аккаунт ASTRA.",
        errors,
        fieldErrors,
        values,
        nextPath,
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = users.createUser({ ...values, passwordHash });
    return establishSession(req, res, user.id, nextPath, next);
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(422).render("pages/register", {
        title: "Регистрация",
        description: "Создайте аккаунт ASTRA.",
        errors: ["Аккаунт с таким email уже существует."],
        fieldErrors: { email: "Аккаунт с таким email уже существует." },
        values: { displayName: String(req.body.displayName || "").trim(), email: String(req.body.email || "").trim().toLowerCase() },
        nextPath: safeNext(req.body.next),
      });
    }
    return next(error);
  }
});

router.get("/login", (req, res) => {
  if (req.session.userId) return res.redirect(safeNext(req.query.next));
  return res.render("pages/login", {
    title: "Войти",
    description: "Вход в личный кабинет ASTRA.",
    error: "",
    email: "",
    nextPath: safeNext(req.query.next),
  });
});

router.post("/login", authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim();
    const password = String(req.body.password || "");
    const nextPath = safeNext(req.body.next);
    const user = users.getUserForLogin(email);
    const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;

    if (!passwordMatches) {
      return res.status(401).render("pages/login", {
        title: "Войти",
        description: "Вход в личный кабинет ASTRA.",
        error: "Неверный email или пароль.",
        email,
        nextPath,
      });
    }

    return establishSession(req, res, user.id, nextPath, next);
  } catch (error) {
    return next(error);
  }
});

router.post("/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("astra.sid");
    return res.redirect(303, "/");
  });
});

module.exports = router;
