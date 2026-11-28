const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const express = require("express");
const session = require("express-session");

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "astra-admin-test-"));
process.env.DATABASE_PATH = path.join(tempDirectory, "test.sqlite");

const db = require("../src/db");
const users = require("../src/repositories/userRepository");
const projects = require("../src/repositories/projectRepository");
const { attachAuthContext, verifyCsrf } = require("../src/middleware/auth");
const { parseImageUploads, removeImage } = require("../src/utils/imageUploads");
const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "../views"));
app.use(express.urlencoded({ extended: false }));
app.use(parseImageUploads);
app.use(session({ secret: "astra-admin-test-session", resave: false, saveUninitialized: false }));
app.use(attachAuthContext);
app.use((req, res, next) => {
  Object.assign(res.locals, { currentPath: req.path, year: 2026 });
  next();
});
app.use(verifyCsrf);
app.use(require("../src/routes/auth"));
app.use("/admin", require("../src/routes/admin"));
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
  return async (url, values, method = values ? "POST" : "GET") => {
    const isMultipart = values instanceof FormData;
    const response = await fetch(`${baseUrl}${url}`, {
      method,
      redirect: "manual",
      headers: { ...(cookie ? { cookie } : {}), ...(values && !isMultipart ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      ...(values ? { body: isMultipart ? values : new URLSearchParams(values) } : {}),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return { status: response.status, text: await response.text(), location: response.headers.get("location"), headers: response.headers };
  };
}

function csrf(html) {
  const token = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(token);
  return token[1];
}

async function signIn(browser, identifier, password) {
  const page = await browser("/login");
  return browser("/login", { _csrf: csrf(page.text), email: identifier, password, next: "/admin" });
}

const admin = browserSession();
const user = users.createUser({
  displayName: "Редактируемый автор",
  email: "author@astra.local",
  passwordHash: bcrypt.hashSync("Initial123", 4),
});

test("admin sections use tabs and mutations return JSON without a redirect", async () => {
  const guest = browserSession();
  const denied = await guest("/admin");
  assert.equal(denied.status, 302);
  assert.equal(denied.location, "/login?next=%2Fadmin");

  await signIn(admin, "Yoshimru", "test");
  const page = await admin("/admin");
  assert.equal(page.status, 200);
  assert.match(page.text, /data-admin-tab="users"/);
  assert.match(page.text, /data-admin-tab="projects"/);
  assert.match(page.text, /<th>ID<\/th>/);
  assert.ok(page.text.includes(`<span class="admin-record-id">${user.id}</span>`));
  assert.match(page.text, /data-admin-dialog="user"/);
  assert.match(page.text, /data-admin-dialog="project"/);
  const projectData = page.text.match(/data-edit-project="([^"]+)"/);
  assert.ok(projectData);
  const projectRecord = JSON.parse(projectData[1]
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&#34;", '"')
    .replaceAll("&#39;", "'"));
  assert.ok(Array.isArray(projectRecord.rewards));
  assert.ok(page.text.includes(`<span class="admin-record-id">${projectRecord.id}</span>`));

  const response = await admin(`/admin/users/${user.id}/edit`, {
    _csrf: csrf(page.text), displayName: "Новый автор", email: "new-author@astra.local", role: "creator", password: "",
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.deepEqual(JSON.parse(response.text), { ok: true });
  assert.equal(users.getUserById(user.id).display_name, "Новый автор");
  assert.equal(users.getUserById(user.id).role, "creator");

  const regularUser = browserSession();
  await signIn(regularUser, "new-author@astra.local", "Initial123");
  const forbidden = await regularUser("/admin");
  assert.equal(forbidden.status, 403);
});

test("admin can fully edit project fields and replace a user's password", async () => {
  const page = await admin("/admin");
  const category = projects.getCategories()[0];
  const project = projects.createProject({
    categoryId: category.id,
    slug: "admin-edit-test",
    title: "Тестовый проект",
    subtitle: "Исходный подзаголовок",
    excerpt: "Достаточно длинное краткое описание тестового проекта.",
    description: "Достаточно подробное описание тестового проекта для проверки редактирования.",
    platform: "PC",
    imageUrl: "/images/creative-placeholder",
    heroImageUrl: "/images/creative-placeholder",
    goalAmount: 100000,
    ownerId: user.id,
  });
  const reward = project.rewards[0];
  const paymentId = randomUUID();
  assert.equal(projects.completeDemoPayment({
    projectId: project.id, userId: user.id, rewardId: reward.id, quotedAmount: reward.amount, paymentId,
  }), "paid");
  const projectForm = new FormData();
  for (const [key, value] of Object.entries({
    _csrf: csrf(page.text),
    currentSlug: project.slug,
    slug: "admin-edited-world",
    title: "Изменённый проект",
    subtitle: "Новый подзаголовок",
    categoryId: category.id,
    ownerId: "",
    platform: "PC · Mac",
    excerpt: "Обновлённое краткое описание проекта для сообщества.",
    description: "Полностью переписанное описание тестового проекта для проверки всех редактируемых свойств.",
    imageUrl: project.image_url,
    heroImageUrl: project.hero_image_url,
    goalAmount: "1",
    pledgedAmount: "1",
    backersCount: "1",
    daysLeft: "12",
    status: "closed",
    featured: "1",
    rewards: JSON.stringify([
      { id: reward.id, amount: 800, title: "Звёздный участник", description: "Доступ к материалам проекта.", estimated_delivery: "После релиза" },
      { amount: 2400, title: "Хранитель", description: "Доступ и имя в благодарностях.", estimated_delivery: "Декабрь 2027" },
    ]),
  })) projectForm.append(key, String(value));
  projectForm.append("coverFile", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=", "base64")], { type: "image/png" }), "cover.png");
  const response = await admin(`/admin/projects/${project.id}/edit`, projectForm);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.match(page.text, /data-project-metric="goal_amount"/);
  assert.match(page.text, /data-project-metric="pledged_amount"/);
  assert.match(page.text, /data-project-metric="backers_count"/);
  assert.doesNotMatch(page.text, /name="(?:goalAmount|pledgedAmount|backersCount)"/);
  const updated = projects.getProjectBySlug("admin-edited-world");
  assert.equal(updated.title, "Изменённый проект");
  assert.equal(updated.goal_amount, 100000);
  assert.equal(updated.pledged_amount, reward.amount);
  assert.equal(updated.backers_count, 1);
  assert.equal(updated.status, "closed");
  assert.equal(updated.featured, 1);
  assert.equal(updated.owner_id, null);
  assert.ok(updated.image_url.startsWith("/uploads/"));
  assert.deepEqual(updated.rewards.map((reward) => reward.amount), [800, 2400]);
  assert.equal(updated.rewards[0].id, reward.id);
  assert.notEqual(updated.rewards[1].id, project.rewards[1].id);
  assert.deepEqual(projects.getDemoPayment(project.id, user.id, paymentId), { amount: reward.amount, reward_title: reward.title });
  projects.updateProjectStatus(project.id, "active");
  assert.equal(projects.completeDemoPayment({
    projectId: project.id, userId: user.id, rewardId: reward.id, quotedAmount: 800, paymentId: randomUUID(),
  }), "already_purchased");
  await removeImage(path.basename(updated.image_url));

  const userForm = await admin("/admin");
  const passwordResponse = await admin(`/admin/users/${user.id}/edit`, {
    _csrf: csrf(userForm.text), displayName: "Новый автор", email: "new-author@astra.local", role: "creator", password: "Changed123",
  });
  assert.equal(passwordResponse.status, 200);
  assert.equal(await bcrypt.compare("Changed123", users.getUserWithPasswordByEmail("new-author@astra.local").password_hash), true);
});

test("admin list searches by Unicode name and ID and paginates results", async () => {
  for (let index = 0; index < 12; index += 1) {
    users.createUser({
      displayName: `Пользователь ${index}`,
      email: `page-${index}@astra.local`,
      passwordHash: "test-hash",
    });
  }
  const secondPage = await admin("/admin/fragment?usersPage=2");
  assert.match(secondPage.text, /data-users-page="2"/);
  assert.match(secondPage.text, /Страница <strong>2<\/strong>/);

  const query = encodeURIComponent("ПОЛЬЗОВАТЕЛЬ 7");
  const search = await admin(`/admin/fragment?usersSearch=${query}`);
  assert.match(search.text, /<strong>Пользователь 7<\/strong>/);
  assert.match(search.text, /data-users-search="ПОЛЬЗОВАТЕЛЬ 7"/);
  const searchByUserId = await admin(`/admin/fragment?usersSearch=${user.id}`);
  assert.match(searchByUserId.text, /<strong>Новый автор<\/strong>/);

  const categoryId = projects.getCategories()[0].id;
  let projectSearchTarget;
  for (let index = 0; index < 11; index += 1) {
    const createdProject = projects.createProject({
      categoryId,
      slug: `admin-page-project-${index}`,
      title: `Admin page project ${index}`,
      subtitle: "",
      excerpt: "Достаточно длинное описание проекта для тестирования поиска.",
      description: "Достаточно подробное описание тестового проекта для проверки постраничной навигации.",
      platform: "PC",
      imageUrl: "/images/creative-placeholder",
      heroImageUrl: "/images/creative-placeholder",
      goalAmount: 100000,
    });
    if (index === 7) projectSearchTarget = createdProject;
  }
  const projectPage = await admin("/admin/fragment?projectsPage=2");
  assert.match(projectPage.text, /data-projects-page="2"/);
  const searchByProjectId = await admin(`/admin/fragment?projectsSearch=${projectSearchTarget.id}`);
  assert.match(searchByProjectId.text, /<strong>Admin page project 7<\/strong>/);
});
