const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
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
app.use("/projects", require("../src/routes/projects"));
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

function formValue(html, name) {
  const match = html.match(new RegExp(`name="${name}" value="([^"]+)"`));
  assert.ok(match, `The form must expose the ${name} field.`);
  return match[1];
}

function csrf(html) {
  return formValue(html, "_csrf");
}

function checkoutFields(html) {
  return Object.fromEntries(["_csrf", "paymentId", "signature", "rewardId", "quotedAmount"].map((name) => [name, formValue(html, name)]));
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
  assert.doesNotMatch(profile.html, /ash-oath|password_hash|AstraTest123/);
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
  const pay = (entry, backer, reward) => projects.completeDemoPayment({
    projectId: entry.id, userId: backer.id, rewardId: reward.id, quotedAmount: reward.amount, paymentId: randomUUID(),
  });
  assert.equal(pay(own, other, own.rewards[1]), "paid");
  assert.equal(pay(theirs, user, theirs.rewards[0]), "paid");
  assert.equal(pay(theirs, user, theirs.rewards[1]), "paid");
  users.promoteToCreator(user.id);

  const response = await account("/profile?userId=" + other.id);
  assert.match(response.html, /my-profile-project/);
  assert.doesNotMatch(response.html, /another-profile-project|ash-oath/);
  assert.match(response.html, /Автор/);
  assert.match(response.html, /Вкладов в проекты<\/dt><dd>2<\/dd>/);
  assert.ok(response.html.includes(formatMoney(own.rewards[1].amount)));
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

test("demo checkout returns to the selected reward after login and only a confirmed POST registers a contribution", async () => {
  const project = projects.getProjectBySlug("whale-post");
  const reward = project.rewards[0];
  const projectUrl = `/projects/${project.slug}`;
  const checkoutUrl = `${projectUrl}/checkout`;
  const selectionUrl = `${checkoutUrl}?reward=${reward.id}`;
  const backer = browserSession();

  const detail = await backer(projectUrl);
  assert.match(detail.html, new RegExp(`href="${checkoutUrl}\\?reward=${reward.id}"`));
  assert.doesNotMatch(detail.html, /\/back"/);
  const redirect = await backer(selectionUrl);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.location, `/login?next=${encodeURIComponent(selectionUrl)}`);

  const login = await backer(redirect.location);
  const signedIn = await backer("/login", {
    _csrf: csrf(login.html), email: credentials.email, password: credentials.password, next: formValue(login.html, "next"),
  });
  assert.equal(signedIn.status, 303);
  assert.equal(signedIn.location, selectionUrl);

  const page = await backer(signedIn.location);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.match(page.html, /Подтвердите вклад/);
  assert.match(page.html, /Деньги не спишутся/);
  assert.ok(page.html.includes(reward.title));
  assert.ok(page.html.includes(formatMoney(reward.amount)));
  assert.equal(projects.getProjectById(project.id).pledged_amount, project.pledged_amount);

  const values = checkoutFields(page.html);
  assert.equal((await backer(checkoutUrl, { ...values, _csrf: "" })).status, 403);
  const rejected = await backer(checkoutUrl, { ...values, quotedAmount: String(project.rewards[1].amount) });
  assert.equal(rejected.status, 422);
  assert.match(rejected.html, /Откройте награду заново/);
  assert.equal((await backer(checkoutUrl, { ...values, rewardId: String(project.rewards[1].id) })).status, 422);
  assert.equal((await backer(checkoutUrl, { ...values, paymentId: randomUUID() })).status, 422);
  const otherProject = projects.getProjectBySlug("ash-oath");
  const foreignReward = otherProject.rewards[0];
  assert.equal((await backer(`${checkoutUrl}?reward=${foreignReward.id}`)).status, 422);
  assert.equal(projects.getProjectById(project.id).pledged_amount, project.pledged_amount);

  // Retrying the very same submission must not register a second payment.
  const [paid, retry] = await Promise.all([backer(checkoutUrl, values), backer(checkoutUrl, values)]);
  const receiptUrl = `${checkoutUrl}/${values.paymentId}`;
  assert.equal(paid.status, 303);
  assert.equal(retry.status, 303);
  assert.equal(paid.location, receiptUrl);
  assert.equal(retry.location, receiptUrl);

  const receipt = await backer(receiptUrl);
  assert.equal(receipt.status, 200);
  assert.equal(receipt.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(receipt.html, /Вклад учтён/);
  assert.match(receipt.html, /Деньги не списаны/);
  assert.ok(receipt.html.includes(reward.title));
  assert.doesNotMatch(receipt.html, /Подтвердить демо-оплату/);

  const updated = projects.getProjectById(project.id);
  assert.equal(updated.pledged_amount, project.pledged_amount + reward.amount);
  assert.equal(updated.backers_count, project.backers_count + 1);
  assert.equal((await backer(`/projects/${otherProject.slug}/checkout/${values.paymentId}`)).status, 404);
  assert.equal((await browserSession()(receiptUrl)).status, 302);

  const other = browserSession();
  const otherForm = await other("/register");
  assert.equal((await other("/register", {
    ...credentials, email: "other-checkout@astra.local", _csrf: csrf(otherForm.html),
  })).status, 303);
  const otherPage = await other(selectionUrl);
  assert.equal((await other(checkoutUrl, { ...values, _csrf: csrf(otherPage.html) })).status, 422);
  assert.equal((await other(receiptUrl)).status, 404);
});

test("demo checkout cannot confirm an old reward price or a closed campaign", async () => {
  const project = projects.getProjectBySlug("salt-and-silk");
  const reward = project.rewards[0];
  const checkoutUrl = `/projects/${project.slug}/checkout`;
  const selectionUrl = `${checkoutUrl}?reward=${reward.id}`;
  const original = await account(selectionUrl);
  assert.equal(original.status, 200);

  db.prepare("UPDATE rewards SET amount = amount + 1 WHERE id = ?").run(reward.id);
  const changed = await account(checkoutUrl, checkoutFields(original.html));
  assert.equal(changed.status, 409);
  assert.match(changed.html, /Награда изменилась/);

  const fresh = await account(selectionUrl);
  assert.equal(fresh.status, 200);
  projects.updateProjectStatus(project.id, "closed");
  const closed = await account(checkoutUrl, checkoutFields(fresh.html));
  assert.equal(closed.status, 409);
  assert.match(closed.html, /больше не принимает вклады/);
  assert.equal((await account(selectionUrl)).status, 409);
  assert.equal(projects.getProjectById(project.id).pledged_amount, project.pledged_amount);
});

test("two independent checkouts cannot buy the same reward twice on one account", async () => {
  const project = projects.getProjectBySlug("blue-herbarium");
  const [reward, secondReward] = project.rewards;
  const projectUrl = `/projects/${project.slug}`;
  const checkoutUrl = `${projectUrl}/checkout`;
  const selectionUrl = `${checkoutUrl}?reward=${reward.id}`;
  const first = checkoutFields((await account(selectionUrl)).html);
  const second = checkoutFields((await account(selectionUrl)).html);
  assert.notEqual(first.paymentId, second.paymentId);

  const results = await Promise.all([account(checkoutUrl, first), account(checkoutUrl, second)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [303, 409]);
  const receiptUrl = results.find(({ status }) => status === 303).location;
  const rejected = results.find(({ status }) => status === 409);
  assert.match(rejected.html, /Награда уже оформлена/);
  assert.ok(rejected.html.includes(`href="${receiptUrl}"`));
  assert.doesNotMatch(rejected.html, /Подтвердить демо-оплату/);

  const reopened = await account(selectionUrl);
  assert.equal(reopened.status, 409);
  assert.match(reopened.html, /Повторный вклад не добавлен/);
  const detail = await account(projectUrl);
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  assert.match(detail.html, /Уже оформлена/);
  assert.ok(detail.html.includes(`href="${receiptUrl}"`));
  assert.ok(!detail.html.includes(`href="${selectionUrl}"`));
  assert.ok(detail.html.includes(`href="${checkoutUrl}?reward=${secondReward.id}"`));
  assert.equal(projects.getProjectById(project.id).pledged_amount, project.pledged_amount + reward.amount);
  assert.equal(projects.getProjectById(project.id).backers_count, project.backers_count + 1);
  assert.equal((await account(receiptUrl)).status, 200);

  const guest = await browserSession()(projectUrl);
  assert.ok(guest.html.includes(`href="${selectionUrl}"`));
  assert.ok(!guest.html.includes(receiptUrl));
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
  for (const section of ["studio-project", "studio-story", "studio-rewards", "studio-cover"]) {
    assert.ok(createPage.html.includes(`href="#${section}"`));
    assert.ok(createPage.html.includes(`id="${section}"`));
  }
  const invalid = await creatorBrowser("/developers/create", {
    _csrf: csrf(createPage.html), title: "Название сохранено", goalAmount: "50000oops",
  });
  assert.equal(invalid.status, 422);
  assert.match(invalid.html, /value="Название сохранено"/);
  assert.match(invalid.html, /data-form-errors/);
  assert.match(invalid.html, /href="#goalAmount"/);
  assert.match(invalid.html, /id="goalAmount"[^>]*aria-invalid="true"[^>]*goalAmount-error/);

  const image = new FormData();
  image.append("_csrf", csrf(createPage.html));
  image.append("title", "Файловая обложка");
  image.append("subtitle", "Проверка загрузки");
  image.append("excerpt", "Тестовая обложка проекта загружается из файла.");
  image.append("description", "Подробное описание тестового проекта с загруженной обложкой для проверки формы запуска.");
  image.append("platform", "PC");
  image.append("categoryId", String(projects.getCategories()[0].id));
  image.append("goalAmount", "50123");
  for (const field of ["title", "amount", "description", "estimated_delivery"]) image.append(`reward-0-${field}`, "");
  image.append("coverFile", new Blob(["not an image"], { type: "image/png" }), "cover.png");
  const invalidCover = await creatorBrowser("/developers/create", image);
  assert.equal(invalidCover.status, 422);
  assert.match(invalidCover.html, /href="#coverFile"/);
  assert.match(invalidCover.html, /value="Файловая обложка"/);
  image.delete("coverFile");
  image.append("coverFile", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=", "base64")], { type: "image/png" }), "cover.png");
  const created = await creatorBrowser("/developers/create", image);
  assert.equal(created.status, 303);
  const project = projects.getProjectBySlug("faylovaya-oblozhka");
  assert.equal(project.goal_amount, 50123);
  assert.ok(project.image_url.startsWith("/uploads/"));
  assert.equal(project.hero_image_url, project.image_url);
  assert.deepEqual(project.rewards.map(({ amount }) => amount), [500, 1500]);
  await removeImage(path.basename(project.image_url));

  const adminBrowser = browserSession();
  const adminLogin = await adminBrowser("/login");
  await adminBrowser("/login", { _csrf: csrf(adminLogin.html), email: "Yoshimru", password: "test" });
  assert.equal((await adminBrowser("/developers/create")).status, 403);
});

test("creators can publish custom rewards, with field errors preserving their draft", async () => {
  const creator = browserSession();
  const registration = await creator("/register");
  const registered = await creator("/register", {
    _csrf: csrf(registration.html), ...credentials, email: "reward-creator@astra.local",
  });
  assert.equal(registered.status, 303);
  const profile = await creator("/profile");
  const application = await creator("/profile/creator", {
    _csrf: csrf(profile.html), specialization: "Иллюстрация", confirmCreator: "yes",
    bio: "Создаю иллюстрированные издания и печатные материалы для независимых художественных проектов.",
  });
  assert.equal(application.status, 303);

  const url = "/developers/create";
  const page = await creator(url);
  assert.equal(page.status, 200);
  const fields = {
    _csrf: csrf(page.html), title: "Атлас наград", categoryId: String(projects.getCategories()[0].id),
    excerpt: "Иллюстрированный атлас с несколькими уровнями поддержки.",
    description: "Сбор позволит закончить серию иллюстраций, собрать печатный макет и выпустить атлас.",
    goalAmount: "50000",
  };
  const artbook = { title: "Артбук <Орбиты>", amount: "2400", description: "Печатный артбук с иллюстрациями.", estimated_delivery: "Через месяц после сбора" };
  const postcard = { title: "Открытка", amount: "750", description: "Иллюстрированная открытка.", estimated_delivery: "После завершения сбора" };
  const form = new FormData();
  for (const [field, value] of Object.entries(fields)) form.set(field, value);
  for (const [index, reward] of [[0, artbook], [2, postcard]]) {
    for (const [field, value] of Object.entries(reward)) form.set(`reward-${index}-${field}`, value);
  }
  form.set("reward-2-amount", "750.5");
  form.set("reward-2-estimated_delivery", "");

  const invalid = await creator(url, form);
  assert.equal(invalid.status, 422);
  assert.match(invalid.html, /href="#reward-2-amount">Награда 2:/);
  assert.match(invalid.html, /href="#reward-2-estimated_delivery">Награда 2:/);
  assert.match(invalid.html, /id="reward-2-amount"[^>]*value="750\.5"[^>]*aria-invalid="true"[^>]*reward-2-amount-error/);
  assert.match(invalid.html, /value="Артбук &lt;Орбиты&gt;"/);
  assert.match(invalid.html, /Печатный артбук с иллюстрациями\.<\/textarea>/);
  assert.equal(projects.getProjectBySlug("atlas-nagrad"), null);

  form.set("reward-2-amount", postcard.amount);
  form.set("reward-2-estimated_delivery", postcard.estimated_delivery);
  const limitAttribute = page.html.match(/data-reward-limit="(\d+)"/);
  assert.ok(limitAttribute);
  const limit = Number(limitAttribute[1]);
  form.set(`reward-${limit}-title`, "Лишняя награда");
  const excess = await creator(url, form);
  assert.equal(excess.status, 422);
  assert.match(excess.html, new RegExp(`href="#studio-rewards">Можно добавить не более ${limit} наград`));
  assert.equal(projects.getProjectBySlug("atlas-nagrad"), null);
  form.delete(`reward-${limit}-title`);

  const created = await creator(url, form);
  assert.equal(created.status, 303);
  assert.equal(created.location, "/projects/atlas-nagrad?created=1");
  const project = projects.getProjectBySlug("atlas-nagrad");
  assert.deepEqual(project.rewards.map(({ title, amount, description, estimated_delivery }) => ({ title, amount, description, estimated_delivery })), [
    { ...postcard, amount: 750 }, { ...artbook, amount: 2400 },
  ]);

  const detail = await creator(created.location);
  assert.match(detail.html, /Артбук &lt;Орбиты&gt;/);
  assert.match(detail.html, /Через месяц после сбора/);
  const checkoutUrl = `/projects/${project.slug}/checkout`;
  const selectionUrl = `${checkoutUrl}?reward=${project.rewards[0].id}`;
  assert.ok(detail.html.includes(`href="${selectionUrl}"`));
  const checkout = await creator(selectionUrl);
  assert.match(checkout.html, /Открытка/);
  const paid = await creator(checkoutUrl, checkoutFields(checkout.html));
  assert.equal(paid.status, 303);
  assert.equal(projects.getProjectBySlug(project.slug).pledged_amount, 750);
  assert.equal((await creator(selectionUrl)).status, 409);
});

async function registerUpdateUser(slug, role) {
  const browser = browserSession();
  const email = `${slug}@astra.local`;
  const displayName = `Автор ${slug}`;
  const form = await browser("/register");
  const registration = await browser("/register", { ...credentials, email, displayName, _csrf: csrf(form.html) });
  assert.equal(registration.status, 303);
  const { id } = users.getUserWithPasswordByEmail(email);
  if (role === "creator") users.promoteToCreator(id);
  return { browser, id, displayName };
}

function createUpdateProject(slug, ownerId) {
  return projects.createProject({
    slug, ownerId, categoryId: projects.getCategories()[0].id,
    title: `Проект ${slug}`, subtitle: "Творческий проект",
    excerpt: "Тестовая кампания с обновлениями.", description: "Здесь автор делится новостями проекта.",
    platform: "PC", imageUrl: "/images/creative-placeholder", heroImageUrl: "/images/creative-placeholder", goalAmount: 50000,
  });
}

test("a project owner can publish public updates from the profile and visitors can browse them newest first", async () => {
  const creator = await registerUpdateUser("updates-owner", "creator");
  const project = createUpdateProject("update-journal", creator.id);
  const url = `/projects/${project.slug}`;
  const guest = browserSession();
  const empty = await guest(url);
  assert.match(empty.html, /Автор ещё не публиковал обновлений/);
  assert.match(empty.html, /href="#updates"/);
  assert.doesNotMatch(empty.html, /name="updateBody"/);

  const profile = await creator.browser("/profile");
  assert.ok(profile.html.includes(`href="${url}#write-update"`));
  const detail = await creator.browser(url);
  assert.equal(detail.headers.get("cache-control"), "private, no-store");
  assert.ok(detail.html.includes(`action="${url}/updates#write-update" method="post"`));
  const _csrf = csrf(detail.html);

  const oldUpdate = await creator.browser(`${url}/updates`, {
    _csrf, updateTitle: "  Первые новости  ", updateBody: "  Строка один.\r\nСтрока два.  ", authorId: "1",
  });
  assert.equal(oldUpdate.status, 303);
  const oldId = Number(oldUpdate.location.split("#update-")[1]);
  assert.ok(oldId > 0);
  assert.deepEqual(db.prepare("SELECT author_id, title, body FROM project_updates WHERE id = ?").get(oldId), {
    author_id: creator.id, title: "Первые новости", body: "Строка один.\nСтрока два.",
  });

  db.prepare("UPDATE projects SET status = 'closed' WHERE id = ?").run(project.id);
  for (const n of [2, 3, 4, 5]) {
    assert.equal((await creator.browser(`${url}/updates`, { _csrf, updateTitle: `Новости №${n}`, updateBody: "Работа продолжается." })).status, 303);
  }
  const latest = await creator.browser(`${url}/updates`, {
    _csrf, updateTitle: "  Новое <издание> ", updateBody: "Сравнение: 5 > 3 & 2 < 4.",
  });
  assert.equal(latest.status, 303);
  assert.match(latest.location, /^\/projects\/update-journal#update-\d+$/);

  const publicPage = await guest(url);
  assert.equal(publicPage.status, 200);
  assert.match(publicPage.html, /Обновления от автора/);
  assert.match(publicPage.html, /Новое &lt;издание&gt;/);
  assert.match(publicPage.html, /Сравнение: 5 &gt; 3 &amp; 2 &lt; 4\./);
  assert.match(publicPage.html, /<time datetime="\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ">/);
  assert.ok(publicPage.html.includes(creator.displayName));
  assert.ok(publicPage.html.includes(`id="${latest.location.split("#")[1]}"`));
  assert.doesNotMatch(publicPage.html, /name="updateBody"|Первые новости/);
  assert.equal((publicPage.html.match(/class="project-update"/g) || []).length, 5);
  assert.ok(publicPage.html.indexOf("Новое &lt;издание&gt;") < publicPage.html.indexOf("Новости №5"));
  assert.match(publicPage.html, /href="\?updatesPage=2#updates">Старее/);
  assert.match(publicPage.html, /Страница 1 из 2/);

  const older = await guest(`${url}?updatesPage=2`);
  assert.match(older.html, /Первые новости/);
  assert.match(older.html, /Строка один\.\nСтрока два\./);
  assert.match(older.html, /href="\?updatesPage=1#updates">Новее/);
  assert.doesNotMatch(older.html, /Новое &lt;издание&gt;/);
  assert.match((await guest(`${url}?updatesPage=999`)).html, /Страница 2 из 2/);
  assert.match((await guest(`${url}?updatesPage=-1`)).html, /Страница 1 из 2/);
  assert.doesNotMatch((await guest("/projects/whale-post")).html, /Новости №5|Первые новости/);
});

test("update publishing checks CSRF, project ownership, role, status and input on the server", async () => {
  const owner = await registerUpdateUser("updates-rights", "creator");
  const outsider = await registerUpdateUser("updates-outsider", "creator");
  const project = createUpdateProject("protected-journal", owner.id);
  const url = `/projects/${project.slug}`;
  const postUrl = `${url}/updates`;
  const fields = { updateTitle: "Новости проекта", updateBody: "Первый этап завершён." };
  const ownerToken = csrf((await owner.browser(url)).html);
  const outsiderPage = await outsider.browser(url);
  assert.doesNotMatch(outsiderPage.html, /name="updateTitle"/);
  assert.equal((await outsider.browser(postUrl, { ...fields, _csrf: csrf(outsiderPage.html), authorId: String(owner.id) })).status, 403);
  assert.equal((await owner.browser(postUrl, { ...fields, _csrf: "bad-token" })).status, 403);
  const guest = browserSession();
  assert.equal((await guest(postUrl, { ...fields, _csrf: csrf((await guest("/login")).html) })).status, 403);

  const invalid = await owner.browser(postUrl, { _csrf: ownerToken, updateTitle: " ", updateBody: "Черновик ответа" });
  assert.equal(invalid.status, 422);
  assert.match(invalid.html, /href="#updateTitle"/);
  assert.match(invalid.html, /Черновик ответа<\/textarea>/);
  assert.match(invalid.html, /id="updateTitle"[^>]*aria-invalid="true"/);
  const tooLong = await owner.browser(postUrl, { _csrf: ownerToken, updateTitle: "а".repeat(101), updateBody: "я".repeat(3001) });
  assert.equal(tooLong.status, 422);
  assert.match(tooLong.html, /href="#updateTitle"/);
  assert.match(tooLong.html, /href="#updateBody"/);

  db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(owner.id);
  assert.equal((await owner.browser(postUrl, { ...fields, _csrf: ownerToken })).status, 403);
  users.promoteToCreator(owner.id);
  db.prepare("UPDATE projects SET status = 'draft' WHERE id = ?").run(project.id);
  assert.equal((await owner.browser(postUrl, { ...fields, _csrf: ownerToken })).status, 403);
  assert.doesNotMatch((await owner.browser(url)).html, /id="updates"|name="updateBody"/);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM project_updates WHERE project_id = ?").get(project.id).total, 0);
});
