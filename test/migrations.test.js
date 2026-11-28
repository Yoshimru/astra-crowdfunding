const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "astra-migration-test-"));
const modulePath = require.resolve("../src/db");
let db;

function restartDatabase() {
  db?.close();
  delete require.cache[modulePath];
  db = require(modulePath);
}

test.after(() => {
  db?.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

const comic = {
  category: "comics", slug: "night-city-comics", title: "Город после дождя", subtitle: "Комикс о ночной смене и случайных встречах",
  excerpt: "Графическая история о городе, который раскрывается только тем, кто не спешит домой.",
  description: "«Город после дождя» — независимый графический роман о ночных маршрутах, небольших кафе и людях, чьи пути пересекаются на короткое время. Средства нужны на финальные главы, цветокоррекцию и печать первого тома.",
  platform: "Комикс · печатный и цифровой выпуск", cover: "/images/creative-placeholder", goal: 550000, pledged: 319000, backers: 312, days: 12,
  rewards: [
    [500, "Поддержать проект", "Помочь авторам приблизить идею к воплощению.", "После завершения проекта"],
    [1500, "Ранний участник", "Поддержка проекта и доступ к материалам о его создании.", "После завершения проекта"],
  ],
};

const action = {
  category: "action", slug: "neon-veil", title: "Neon Veil", subtitle: "У памяти есть цена",
  excerpt: "Научная фантастика о памяти, мегаполисе и цене цифрового бессмертия.",
  description: "Стремительный immersive-sim в городе, где воспоминания стали валютой. Взламывайте нейросети, меняйте прошлое персонажей и скрывайтесь от архитекторов сознания.",
  platform: "PC · Xbox Series", cover: "/images/game-art/optimized/wizard-copter.webp", goal: 1800000, pledged: 1404000, backers: 3218, days: 9,
  rewards: [
    [500, "Первый шаг", "Цифровая копия игры после релиза.", "После релиза"],
    [1500, "Исследователь", "Игра, саундтрек и цифровой артбук.", "После релиза"],
  ],
};

const simulator = {
  category: "simulator", slug: "radio-night-shift", title: "Ночная частота", subtitle: "Одна студия, один город, одна ночь в эфире",
  excerpt: "Симулятор ведущего маленькой радиостанции: собирайте эфир из музыки, прогнозов погоды и звонков ночных слушателей.",
  description: "До рассвета вы отвечаете за эфир районного радио. Подбирайте записи из фонотеки, принимайте звонки и восстанавливайте сигнал, когда на город опускается гроза. Сбор поможет записать голоса слушателей, добавить три ночные смены и выпустить игру с русскими субтитрами.",
  platform: "PC · симулятор радиостанции", cover: "/images/demo-projects/radio-night-shift.webp", goal: 520000, pledged: 286000, backers: 208, days: 24,
  rewards: [
    [590, "Ночная смена", "Цифровая копия игры для PC.", "Сентябрь 2027"],
    [1490, "Радиоархив", "Игра, саундтрек и цифровой журнал с вырезанными звонками и заметками ведущих.", "Сентябрь 2027"],
  ],
};

const adventure = {
  category: "adventure", slug: "the-last-harbor", title: "The Last Harbor", subtitle: "Нанесите небо на карту",
  excerpt: "Последняя гавань среди парящих островов ждёт своего картографа.",
  description: "Медитативное приключение о воздушной экспедиции. Управляйте кораблём, составляйте карты и возвращайте имена островам, забытым после Великой Бури.",
  platform: "PC · Nintendo Switch", cover: "/images/game-art/optimized/elven-city.webp", goal: 950000, pledged: 589000, backers: 1104, days: 17,
  rewards: action.rewards,
};

function getProject(slug) {
  return db.prepare("SELECT * FROM projects WHERE slug = ?").get(slug);
}

function getRewards(projectId) {
  return db.prepare("SELECT * FROM rewards WHERE project_id = ? ORDER BY amount, id").all(projectId);
}

function getCategory(slug) {
  return db.prepare("SELECT * FROM categories WHERE slug = ?").get(slug);
}

function startLegacyFixture(filename) {
  process.env.DATABASE_PATH = path.join(tempDirectory, filename);
  restartDatabase();
  db.exec("DELETE FROM projects; DELETE FROM app_migrations;");
  return db.prepare("SELECT id FROM users WHERE role = 'admin'").get().id;
}

function insertFixture(project, { ownerId = null, hero = project.cover, ...overrides } = {}) {
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO projects (
      category_id, slug, title, subtitle, excerpt, description, platform, image_url, hero_image_url,
      goal_amount, pledged_amount, backers_count, days_left, owner_id
    ) VALUES (@categoryId, @slug, @title, @subtitle, @excerpt, @description, @platform, @cover, @hero,
      @goal, @pledged, @backers, @days, @ownerId)
  `).run({ ...project, ...overrides, categoryId: getCategory(project.category).id, hero, ownerId });
  const insertReward = db.prepare("INSERT INTO rewards (project_id, amount, title, description, estimated_delivery) VALUES (?, ?, ?, ?, ?)");
  for (const reward of project.rewards) insertReward.run(lastInsertRowid, ...reward);
  return lastInsertRowid;
}

test("existing databases gain an update feed without losing their projects or posts on restart", () => {
  startLegacyFixture("project-updates.sqlite");
  const authorId = db.prepare("INSERT INTO users (display_name, email, password_hash, role) VALUES (?, ?, ?, 'creator')")
    .run("Писатель", "migration-author@astra.local", "test-hash").lastInsertRowid;
  const projectId = insertFixture({ ...comic, slug: "journal-migration" }, { ownerId: authorId });
  db.exec("DROP TABLE project_updates");
  restartDatabase();
  assert.equal(getProject("journal-migration").id, projectId);
  assert.equal(getRewards(projectId).length, comic.rewards.length);
  db.prepare("INSERT INTO project_updates (project_id, author_id, title, body) VALUES (?, ?, ?, ?)")
    .run(projectId, authorId, "Новый выпуск", "Иллюстрации готовы.");
  restartDatabase();
  const readUpdate = db.prepare("SELECT author_id, title FROM project_updates WHERE project_id = ?");
  assert.deepEqual(readUpdate.get(projectId), { author_id: authorId, title: "Новый выпуск" });
  db.prepare("DELETE FROM users WHERE id = ?").run(authorId);
  assert.deepEqual(readUpdate.get(projectId), { author_id: null, title: "Новый выпуск" });
  db.prepare("DELETE FROM projects WHERE id = ?").run(projectId);
  assert.equal(readUpdate.get(projectId), undefined);
});

test("upgrading the original database removes unused stock demos without deleting legacy contributions", () => {
  const userId = startLegacyFixture("original.sqlite");
  const removedId = insertFixture(action);
  const archivedId = insertFixture(comic, { pledged: comic.pledged + 2000, backers: comic.backers + 1 });
  const archived = getProject(comic.slug);
  const rewards = getRewards(archivedId);
  const { id: categoryId } = getCategory("comics");
  db.prepare("UPDATE categories SET image_url = ? WHERE id = ?").run("/images/game-art/optimized/elven-city.webp", categoryId);
  db.exec(`
    DELETE FROM categories WHERE slug = 'simulator';
    DROP TABLE app_migrations;
    DROP INDEX idx_project_contributions_demo_payment;
    DROP INDEX idx_project_contributions_demo_reward;
    ALTER TABLE project_contributions DROP COLUMN demo_payment_id;
    ALTER TABLE project_contributions DROP COLUMN demo_reward_title;
    ALTER TABLE project_contributions DROP COLUMN demo_reward_id;
  `);
  db.prepare("INSERT INTO project_contributions (project_id, user_id, amount) VALUES (?, ?, 500), (?, ?, 1500)")
    .run(archivedId, userId, archivedId, userId);

  restartDatabase();

  assert.equal(getProject(action.slug), undefined);
  assert.deepEqual(getRewards(removedId), []);
  assert.deepEqual(getProject(comic.slug), { ...archived, status: "closed" });
  assert.deepEqual(getRewards(archivedId), rewards);
  assert.equal(getCategory("comics").id, categoryId);
  assert.equal(getCategory("comics").image_url, "/images/demo-projects/midnight-greenhouse.webp");
  assert.equal(db.prepare("SELECT COUNT(*) FROM projects WHERE category_id = ?").pluck().get(getCategory("simulator").id), 2);
  assert.equal(db.prepare("SELECT COUNT(*) FROM projects WHERE status = 'active'").pluck().get(), 28);
  const contributions = db.prepare("SELECT amount, demo_payment_id, demo_reward_title FROM project_contributions WHERE project_id = ? ORDER BY id");
  assert.deepEqual(contributions.all(archivedId), [
    { amount: 500, demo_payment_id: null, demo_reward_title: null },
    { amount: 1500, demo_payment_id: null, demo_reward_title: null },
  ]);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});

test("upgrading v2 preserves receipts and custom campaigns, handles slug collisions and runs only once", () => {
  const userId = startLegacyFixture("v2.sqlite");
  const archivedId = insertFixture(simulator);
  const ownedId = insertFixture(comic, { ownerId: userId });
  const authoredId = insertFixture(comic, { slug: "tide-station", title: "Маяк моего проекта", ownerId: userId });
  const custom = "/uploads/custom-cover.webp";
  insertFixture(action, { hero: custom });
  insertFixture(adventure, { pledged: adventure.pledged + 100 });
  db.prepare("UPDATE categories SET image_url = ? WHERE slug = 'action'").run(custom);
  db.prepare("INSERT INTO app_migrations (name) VALUES ('demo-catalog-v2')").run();
  const receiptId = randomUUID();
  // A receipt prevents hard deletion even if the funding counters still match the original values.
  db.prepare("INSERT INTO project_contributions (project_id, user_id, amount, demo_payment_id, demo_reward_title) VALUES (?, ?, 590, ?, 'Ночная смена')")
    .run(archivedId, userId, receiptId);
  const edited = getProject(action.slug);
  const editedFunding = getProject(adventure.slug);
  const authored = getProject("tide-station");
  const owned = getProject(comic.slug);

  restartDatabase();

  assert.deepEqual(getProject(action.slug), edited);
  assert.deepEqual(getProject(adventure.slug), editedFunding);
  assert.equal(getCategory("action").image_url, custom);
  assert.deepEqual(getProject(comic.slug), owned);
  assert.deepEqual(getProject("tide-station"), authored);
  const newProject = getProject("tide-station-demo");
  assert.equal(newProject.title, "Станция прилива");
  assert.equal(newProject.image_url, "/images/demo-projects/tide-station.webp");
  assert.equal(getProject(simulator.slug).status, "closed");
  assert.deepEqual(db.prepare("SELECT project_id, user_id, amount, demo_reward_title FROM project_contributions WHERE demo_payment_id = ?").get(receiptId), {
    project_id: archivedId, user_id: userId, amount: 590, demo_reward_title: "Ночная смена",
  });
  assert.throws(() => db.prepare("INSERT INTO project_contributions (project_id, user_id, amount, demo_payment_id) VALUES (?, ?, 590, ?)")
    .run(ownedId, userId, receiptId), /UNIQUE constraint failed/);

  db.prepare("DELETE FROM projects WHERE id = ?").run(newProject.id);
  db.prepare("UPDATE projects SET title = 'Изменённый проект' WHERE slug = 'ash-oath'").run();
  const count = db.prepare("SELECT COUNT(*) FROM projects").pluck().get();
  restartDatabase();
  assert.equal(db.prepare("SELECT COUNT(*) FROM projects").pluck().get(), count);
  assert.equal(getProject("ash-oath").title, "Изменённый проект");
  assert.equal(getProject("tide-station").id, authoredId);
  assert.equal(getProject("tide-station-demo"), undefined);
});

test("reward purchase migration links the first identifiable receipt without erasing history", () => {
  const userId = startLegacyFixture("purchases.sqlite");
  const projectId = insertFixture(comic, { ownerId: userId });
  const [first, second] = getRewards(projectId);
  db.prepare(`
    INSERT INTO rewards (project_id, title, description, amount, estimated_delivery)
    VALUES (?, ?, ?, ?, ?)
  `).run(projectId, first.title, first.description, first.amount + 100, first.estimated_delivery);
  db.exec(`
    DROP INDEX idx_project_contributions_demo_reward;
    ALTER TABLE project_contributions DROP COLUMN demo_reward_id;
  `);
  const insert = db.prepare(`
    INSERT INTO project_contributions (project_id, user_id, amount, demo_payment_id, demo_reward_title)
    VALUES (?, ?, ?, ?, ?)
  `);
  const firstReceipt = randomUUID();
  insert.run(projectId, userId, first.amount, firstReceipt, first.title);
  insert.run(projectId, userId, first.amount, randomUUID(), first.title);
  insert.run(projectId, userId, second.amount - 100, randomUUID(), second.title);
  insert.run(projectId, userId, second.amount, randomUUID(), "Удалённая награда");
  insert.run(projectId, userId, second.amount, null, null);
  insert.run(projectId, userId, first.amount + 200, randomUUID(), first.title);
  const before = getProject(comic.slug);

  restartDatabase();

  const linkedRewards = () => db.prepare(`
    SELECT demo_reward_id FROM project_contributions WHERE project_id = ? ORDER BY id
  `).pluck().all(projectId);
  const expectedLinks = [first.id, null, second.id, null, null, null];
  assert.deepEqual(linkedRewards(), expectedLinks);
  assert.equal(db.prepare("SELECT demo_payment_id FROM project_contributions WHERE demo_reward_id = ?").pluck().get(first.id), firstReceipt);
  assert.deepEqual(getProject(comic.slug), before);
  assert.throws(() => db.prepare(`
    INSERT INTO project_contributions (project_id, user_id, amount, demo_payment_id, demo_reward_title, demo_reward_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(projectId, userId, first.amount, randomUUID(), first.title, first.id), /UNIQUE constraint failed/);

  restartDatabase();
  assert.deepEqual(linkedRewards(), expectedLinks);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});
