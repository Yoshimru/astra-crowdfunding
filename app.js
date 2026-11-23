const path = require("node:path");
const express = require("express");
const session = require("express-session");
const compression = require("compression");
const helmet = require("helmet");
const morgan = require("morgan");

const db = require("./src/db");
const SQLiteSessionStore = require("./src/db/SQLiteSessionStore");
const authRoutes = require("./src/routes/auth");
const pageRoutes = require("./src/routes/pages");
const projectRoutes = require("./src/routes/projects");
const adminRoutes = require("./src/routes/admin");
const { attachAuthContext, verifyCsrf } = require("./src/middleware/auth");
const { formatMoney, formatNumber } = require("./src/utils/formatters");
const { parseImageUploads } = require("./src/utils/imageUploads");

const app = express();
const port = Number.parseInt(process.env.PORT || "3000", 10);
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET || "astra-development-session-secret-change-me";

if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET is required in production");
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  }),
);
app.use(compression());
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.urlencoded({ extended: false, limit: "32kb" }));
app.use(parseImageUploads);
app.use(express.static(path.join(__dirname, "public"), { maxAge: "1d", etag: true }));
app.use(
  session({
    name: "astra.sid",
    secret: sessionSecret,
    store: new SQLiteSessionStore(db),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  }),
);
app.use(attachAuthContext);

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.formatMoney = formatMoney;
  res.locals.formatNumber = formatNumber;
  res.locals.year = new Date().getFullYear();
  next();
});
app.use(verifyCsrf);

app.get("/health", (_req, res) => {
  res.json({ status: "ok", database: "connected" });
});

app.use("/", authRoutes);
app.use("/projects", projectRoutes);
app.use("/admin", adminRoutes);
app.use("/", pageRoutes);

app.use((req, res) => {
  res.status(404).render("pages/404", {
    title: "Страница не найдена",
    description: "Такой страницы не существует или она была перемещена.",
  });
});

app.use((error, req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : error.code === "LIMIT_FILE_SIZE" ? 413 : 500;
  if (status >= 500) console.error(error);

  const description =
    status === 500 && process.env.NODE_ENV === "production"
      ? "Попробуйте обновить страницу немного позже."
      : error.message;
  if (req.accepts("json")) return res.status(status).json({ error: description });

  res.status(status).render("pages/error", {
    title: status === 500 ? "Что-то пошло не так" : "Не удалось выполнить запрос",
    description,
    status,
  });
});

const server = app.listen(port, () => {
  console.log(`ASTRA запущена: http://localhost:${port}`);
});

function shutdown(signal) {
  console.log(`${signal}: завершаем работу ASTRA`);
  server.close(() => {
    db.close();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = app;
