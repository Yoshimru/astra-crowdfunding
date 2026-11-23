const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const session = require("express-session");

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "astra-account-test-"));
process.env.DATABASE_PATH = path.join(tempDirectory, "test.sqlite");

const db = require("../src/db");
const users = require("../src/repositories/userRepository");
const projects = require("../src/repositories/projectRepository");
const { attachAuthContext, verifyCsrf } = require("../src/middleware/auth");
const { parseImageUploads, removeImage } = require("../src/utils/imageUploads");
const { formatMoney, formatNumber } = require("../src/utils/formatters");
const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "../views"));
app.use(express.urlencoded({ extended: false }));
app.use(parseImageUploads);
app.use(session({ secret: "astra-account-test-session", resave: false, saveUninitialized: false }));
app.use(attachAuthContext);
app.use((req, res, next) => {
  Object.assign(res.locals, { currentPath: req.path, year: 2026, formatMoney, formatNumber });
  next();
});
app.use(verifyCsrf);
app.use(require("../src/routes/auth"));
app.use(require("../src/routes/pages"));
app.use((error, _req, res, _next) => res.status(error.status || 500).send(error.message));

let server;
let baseUrl;
test.before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

function browserSession() {
  let cookie = "";
  return async (url, values) => {
    const isMultipart = values instanceof FormData;
    const response = await fetch(`${baseUrl}${url}`, {
      method: values ? "POST" : "GET",
      redirect: "manual",
      headers: { ...(cookie ? { cookie } : {}), ...(values && !isMultipart ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      ...(values ? { body: isMultipart ? values : new URLSearchParams(values) } : {}),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return { status: response.status, html: await response.text(), location: response.headers.get("location"), headers: response.headers };
  };
}

function csrf(html) {
  const token = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(token, "The page must expose its CSRF token through the form.");
  return token[1];
}

const account = browserSession();
const credentials = { displayName: "Автор ASTRA", email: "profile@astra.local", password: "AstraTest123", passwordConfirm: "AstraTest123" };

test("a guest is redirected from the private profile to login with a return path", async () => {
  const response = await browserSession()("/profile");
  assert.equal(response.status, 302);
  assert.equal(response.location, "/login?next=%2Fprofile");
});

test("registration opens the real private profile without showing other creators' projects", async () => {
  const form = await account("/register");
  const response = await account("/register", { ...credentials, _csrf: csrf(form.html) });
  assert.equal(response.status, 303);
  assert.equal(response.location, "/profile");

  const profile = await account("/profile");
  assert.equal(profile.status, 200);
  assert.equal(profile.headers.get("cache-control"), "no-store");
  assert.equal(profile.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(profile.html, /Автор ASTRA/);
  assert.match(profile.html, /profile@astra\.local/);
  assert.match(profile.html, /Пока всё начинается с идеи/);
  assert.match(profile.html, /action="\/profile" method="post"/);
  assert.match(profile.html, /role="tablist" aria-label="Разделы профиля"/);
  assert.match(profile.html, /data-profile-tablist hidden/);
  assert.match(profile.html, /id="profile-projects-tab" type="button" role="tab" aria-selected="true"/);
  assert.match(profile.html, /id="profile-projects-panel" role="tabpanel"/);
  assert.match(profile.html, /id="profile-account-panel" role="tabpanel"/);
  assert.match(profile.html, /data-profile-initial-tab="projects"/);
  assert.match(profile.html, /href="#creator-application" data-profile-tab-select="account"/);
  assert.doesNotMatch(profile.html, /id="profile-projects-panel"[^>]*hidden/);
  assert.doesNotMatch(profile.html, /id="profile-account-panel"[^>]*hidden/);
  assert.doesNotMatch(profile.html, /echoes-of-astralis|password_hash|AstraTest123/);
});

test("profile name updates are validated, CSRF-protected and scoped to the signed-in user", async () => {
  const other = users.createUser({ displayName: "Другой автор", email: "other@astra.local", passwordHash: "test-hash" });
  const before = await account("/profile");
  const forged = await account("/profile", { _csrf: "wrong", displayName: "Не сохранять" });
  assert.equal(forged.status, 403);
  assert.equal(users.getUserWithPasswordByEmail(credentials.email).display_name, credentials.displayName);

  const invalid = await account("/profile", { _csrf: csrf(before.html), displayName: "A" });
  assert.equal(invalid.status, 422);
  assert.match(invalid.html, /aria-invalid="true"/);
  assert.match(invalid.html, /href="#displayName"/);

  const updated = await account("/profile", {
    _csrf: csrf(before.html), displayName: "Новая орбита", id: other.id, email: "changed@astra.local", role: "admin",
  });
  assert.equal(updated.status, 303);
  assert.equal(updated.location, "/profile?updated=1#account");
  const user = users.getUserWithPasswordByEmail(credentials.email);
  assert.equal(user.display_name, "Новая орбита");
  assert.equal(user.role, "user");
  assert.equal(user.email, credentials.email);
  assert.equal(users.getUserById(other.id).display_name, "Другой автор");

  const profile = await account(updated.location);
  assert.match(profile.html, /Имя сохранено/);
  assert.match(profile.html, /Новая орбита/);
});

test("profile projects and funding totals belong only to the current creator", async () => {
  const user = users.getUserWithPasswordByEmail(credentials.email);
  const other = users.getUserWithPasswordByEmail("other@astra.local");
  const project = {
    categoryId: projects.getCategories()[0].id, title: "Моя орбита", subtitle: "Независимая идея",
    excerpt: "Идея для проверки проектов личного профиля.", description: "Подробное описание независимой идеи для проверки профиля автора.",
    platform: "PC", imageUrl: "/images/creative-placeholder", heroImageUrl: "/images/creative-placeholder", goalAmount: 100000,
  };
  const own = projects.createProject({ ...project, slug: "my-profile-project", ownerId: user.id });
  const theirs = projects.createProject({ ...project, slug: "another-profile-project", ownerId: other.id });
  projects.backProject(own.id, other.id, 2500);
  projects.backProject(theirs.id, user.id, 500);
  projects.backProject(theirs.id, user.id, 1000);
  users.promoteToCreator(user.id);

  const response = await account("/profile?userId=" + other.id);
  assert.match(response.html, /my-profile-project/);
  assert.doesNotMatch(response.html, /another-profile-project|echoes-of-astralis/);
  assert.match(response.html, /Автор/);
  assert.match(response.html, /Вкладов в проекты<\/dt><dd>2<\/dd>/);
  assert.ok(response.html.includes(formatMoney(2500)));
  assert.equal(projects.getProjectById(own.id).backers_count, 1);
  assert.equal(projects.getProjectById(theirs.id).backers_count, 1);
  assert.deepEqual(projects.getProjectsByOwner(user.id).map((entry) => entry.slug), ["my-profile-project"]);
});

test("login and registration preserve local return paths but reject unsafe or looping destinations", async () => {
  for (const unsafe of ["//example.com", "/\\example.com", "/login", "/register?next=/login", "/a/../login"]) {
    const response = await account("/login?next=" + encodeURIComponent(unsafe));
    assert.equal(response.status, 302);
    assert.equal(response.location, "/profile");
  }
  const local = await account("/register?next=" + encodeURIComponent("/developers/create"));
  assert.equal(local.location, "/developers/create");

  const guest = browserSession();
  const form = await guest("/login?next=" + encodeURIComponent("/projects?q=Мир&sort=new"));
  const response = await guest("/login", { _csrf: csrf(form.html), email: credentials.email, password: credentials.password, next: "/projects?q=Мир&sort=new" });
  assert.equal(response.status, 303);
  assert.equal(new URL(response.location, baseUrl).pathname, "/projects");
  assert.equal(new URL(response.location, baseUrl).searchParams.get("q"), "Мир");
  assert.equal(new URL(response.location, baseUrl).searchParams.get("sort"), "new");
});

test("registration errors retain the entered data and link to the invalid fields", async () => {
  const guest = browserSession();
  const form = await guest("/register");
  const response = await guest("/register", {
    _csrf: csrf(form.html), displayName: "A", email: "invalid-email", password: "AstraTest123", passwordConfirm: "Different123",
  });
  assert.equal(response.status, 422);
  assert.match(response.html, /value="invalid-email"/);
  assert.match(response.html, /href="#email"/);
  assert.match(response.html, /href="#passwordConfirm"/);
  assert.match(response.html, /data-form-errors/);
  assert.doesNotMatch(response.html, /value="AstraTest123"|value="Different123"/);
});

test("a default login returns to the profile and logout removes its access", async () => {
  const guest = browserSession();
  const form = await guest("/login");
  const response = await guest("/login", { _csrf: csrf(form.html), email: credentials.email, password: credentials.password });
  assert.equal(response.status, 303);
  assert.equal(response.location, "/profile");
  const profile = await guest("/profile");
  assert.equal(profile.status, 200);

  const logout = await guest("/logout", { _csrf: csrf(profile.html) });
  assert.equal(logout.status, 303);
  assert.equal(logout.location, "/");
  const privatePage = await guest("/profile");
  assert.equal(privatePage.status, 302);
  assert.equal(privatePage.location, "/login?next=%2Fprofile");
});

test("new pages share the celestial background and keep their core content server-rendered", async () => {
  const guest = browserSession();
  for (const url of ["/", "/login", "/register", "/about"]) {
    const response = await guest(url);
    assert.equal(response.status, 200);
    assert.match(response.html, /data-celestial-background/);
    assert.match(response.html, /class="nebula nebula-emerald"/);
    assert.match(response.html, /<h1/);
  }
  const about = await guest("/about");
  assert.match(about.html, /id="how-it-works"/);
  assert.match(about.html, /id="principles"/);
  assert.match(about.html, /data-motion-toggle/);
  const login = await guest("/login");
  assert.match(login.html, /data-password-toggle/);
  assert.match(login.html, /autocomplete="current-password"/);
});

test("profile output escapes user-controlled names", async () => {
  const profile = await account("/profile");
  const payload = '<script>alert("name")</script>';
  await account("/profile", { _csrf: csrf(profile.html), displayName: payload });
  const response = await account("/profile");
  assert.match(response.html, /&lt;script&gt;/);
  assert.doesNotMatch(response.html, /<script>alert/);
});

test("creator application unlocks project launch and allows cover upload", async () => {
  const creatorBrowser = browserSession();
  const registrationPage = await creatorBrowser("/register");
  await creatorBrowser("/register", {
    _csrf: csrf(registrationPage.html),
    displayName: "Автор проекта",
    email: "future-creator@astra.local",
    password: "CreatorTest123",
    passwordConfirm: "CreatorTest123",
  });

  const profile = await creatorBrowser("/profile");
  assert.match(profile.html, /id="creator-application"/);
  assert.equal((await creatorBrowser("/developers/create")).status, 403);

  const incomplete = await creatorBrowser("/profile/creator", {
    _csrf: csrf(profile.html), specialization: "Иллюстрация", bio: "Коротко", confirmCreator: "",
  });
  assert.equal(incomplete.status, 422);
  assert.match(incomplete.html, /Подтвердите достоверность информации/);
  assert.match(incomplete.html, /data-profile-initial-tab="account"/);

  const application = await creatorBrowser("/profile/creator", {
    _csrf: csrf(profile.html),
    specialization: "Иллюстрация",
    bio: "Создаю авторские иллюстрации и развиваю собственные визуальные проекты для независимых студий.",
    portfolioUrl: "https://portfolio.example",
    confirmCreator: "yes",
  });
  assert.equal(application.status, 303);
  assert.equal(application.location, "/profile?creator=1#creator-application");
  assert.equal(users.getUserWithPasswordByEmail("future-creator@astra.local").role, "creator");
  const createPage = await creatorBrowser("/developers/create");
  assert.equal(createPage.status, 200);
  assert.match(createPage.html, /name="coverFile" type="file"/);

  const image = new FormData();
  image.append("_csrf", csrf(createPage.html));
  image.append("title", "Файловая обложка");
  image.append("subtitle", "Проверка загрузки");
  image.append("excerpt", "Тестовая обложка проекта загружается из файла.");
  image.append("description", "Подробное описание тестового проекта с загруженной обложкой для проверки формы запуска.");
  image.append("platform", "PC");
  image.append("categoryId", String(projects.getCategories()[0].id));
  image.append("goalAmount", "50000");
  image.append("coverFile", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=", "base64")], { type: "image/png" }), "cover.png");
  const created = await creatorBrowser("/developers/create", image);
  assert.equal(created.status, 303);
  const project = projects.getProjectBySlug("faylovaya-oblozhka");
  assert.ok(project.image_url.startsWith("/uploads/"));
  assert.equal(project.hero_image_url, project.image_url);
  await removeImage(path.basename(project.image_url));

  const adminBrowser = browserSession();
  const adminLogin = await adminBrowser("/login");
  await adminBrowser("/login", { _csrf: csrf(adminLogin.html), email: "Yoshimru", password: "test" });
  assert.equal((await adminBrowser("/developers/create")).status, 403);
});
