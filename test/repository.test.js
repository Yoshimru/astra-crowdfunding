const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "astra-test-"));
process.env.DATABASE_PATH = path.join(tempDirectory, "test.sqlite");

const db = require("../src/db");
const repository = require("../src/repositories/projectRepository");
const users = require("../src/repositories/userRepository");

test.after(() => {
  db.close();
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

test("the new demo catalog has two original campaigns per category with local covers and rewards", () => {
  const categories = repository.getCategories();
  assert.equal(categories.length, 14);
  const projects = repository.listProjects();
  assert.equal(projects.length, 28);
  assert.equal(repository.getFeaturedProject().slug, "ash-oath");
  assert.equal(repository.listProjects({ sort: "recommended" })[0].slug, "ash-oath");
  assert.equal(repository.getProjectBySlug("echoes-of-astralis"), null);
  assert.equal(repository.getProjectBySlug("radio-night-shift"), null);
  for (const category of categories) {
    const entries = repository.listProjects({ category: category.slug });
    assert.equal(category.projects_count, 2, category.slug);
    assert.equal(entries.length, 2, category.slug);
    assert.ok(entries.some(({ image_url }) => image_url === category.image_url), category.slug);
  }

  assert.equal(new Set(projects.map(({ image_url }) => image_url)).size, projects.length);
  const urls = [...projects.flatMap(({ image_url, hero_image_url }) => [image_url, hero_image_url]),
    ...categories.map(({ image_url }) => image_url)];
  for (const url of new Set(urls)) {
    assert.match(url, /^\/images\/.*\.webp$/);
    const image = fs.readFileSync(path.join(__dirname, "../public", url));
    assert.equal(image.toString("ascii", 8, 12), "WEBP", `Invalid cover: ${url}`);
  }
  for (const { slug } of projects) {
    const project = repository.getProjectBySlug(slug);
    assert.ok(project.description.length >= 120, slug);
    assert.ok(project.rewards.length >= 2, slug);
    assert.ok(repository.isFundingOpen(project), slug);
    assert.ok(project.rewards.every((reward) => !["Поддержать проект", "Первый шаг"].includes(reward.title)), slug);
  }
});

test("project pagination applies a stable limit and counts the active filtered results", () => {
  const allProjects = repository.listProjects({ sort: "new" });
  const firstPage = repository.listProjects({ sort: "new", limit: 4, offset: 0 });
  const secondPage = repository.listProjects({ sort: "new", limit: 4, offset: 4 });
  const comics = repository.listProjects({ category: "comics" });

  assert.deepEqual(firstPage.map((project) => project.id), allProjects.slice(0, 4).map((project) => project.id));
  assert.deepEqual(secondPage.map((project) => project.id), allProjects.slice(4, 8).map((project) => project.id));
  assert.equal(repository.countProjects({ category: "comics" }), comics.length);
  assert.equal(repository.countProjects({ query: "комиксы", category: "comics" }), comics.length);
  assert.deepEqual(repository.listProjects({ query: "клятва пепла" }).map(({ slug }) => slug), ["ash-oath"]);
  assert.equal(repository.countProjects({ query: "нет такого проекта" }), 0);
  assert.throws(() => repository.listProjects({ limit: 0 }), RangeError);
});

test("distinct rewards increase funds while duplicate purchases leave both counters unchanged", () => {
  const slug = repository.getUniqueSlug("test-world");
  const categoryId = repository.getCategories().find((category) => category.slug === "comics").id;
  const firstBacker = users.createUser({ displayName: "First Backer", email: "first-backer@astra.local", passwordHash: "hash" });
  const secondBacker = users.createUser({ displayName: "Second Backer", email: "second-backer@astra.local", passwordHash: "hash" });
  const project = repository.createProject({
    categoryId,
    slug,
    title: "Test World",
    subtitle: "A test journey",
    excerpt: "A sufficiently detailed project excerpt for repository testing.",
    description: "A longer project description that verifies persistence through the SQLite repository layer.",
    platform: "PC",
    imageUrl: "https://example.com/cover.jpg",
    heroImageUrl: "https://example.com/hero.jpg",
    goalAmount: 100000,
  });

  assert.equal(project.slug, "test-world");
  assert.equal(project.category_name, "Комиксы");
  assert.equal(project.rewards.length, 2);
  assert.doesNotMatch(project.rewards[0].description, /игры/i);
  const [firstTier, secondTier] = project.rewards;
  const payment = {
    projectId: project.id, userId: firstBacker.id, rewardId: firstTier.id, quotedAmount: firstTier.amount, paymentId: randomUUID(),
  };
  assert.equal(repository.completeDemoPayment({ ...payment, quotedAmount: firstTier.amount - 1 }), "reward_changed");
  assert.equal(repository.completeDemoPayment(payment), "paid");
  assert.equal(repository.completeDemoPayment(payment), "paid");
  assert.equal(repository.completeDemoPayment({ ...payment, paymentId: randomUUID() }), "already_purchased");
  assert.equal(repository.completeDemoPayment({ ...payment, rewardId: secondTier.id, quotedAmount: secondTier.amount, paymentId: randomUUID() }), "paid");
  assert.equal(repository.completeDemoPayment({ ...payment, userId: secondBacker.id, paymentId: randomUUID() }), "paid");

  const updated = repository.getProjectBySlug(project.slug);
  assert.equal(updated.pledged_amount, firstTier.amount * 2 + secondTier.amount);
  assert.equal(updated.backers_count, 2);
  assert.equal(repository.countUserContributions(firstBacker.id), 2);
  assert.equal(repository.countUserContributions(secondBacker.id), 1);

  const otherReward = repository.getProjectBySlug("ash-oath").rewards[0];
  assert.equal(repository.completeDemoPayment({ ...payment, rewardId: otherReward.id, quotedAmount: otherReward.amount, paymentId: randomUUID() }), "reward_changed");

  db.prepare("UPDATE projects SET days_left = 0 WHERE id = ?").run(project.id);
  assert.equal(repository.completeDemoPayment({
    ...payment, userId: secondBacker.id, rewardId: secondTier.id, quotedAmount: secondTier.amount, paymentId: randomUUID(),
  }), "closed");
  repository.updateProjectStatus(project.id, "closed");
  db.prepare("DELETE FROM rewards WHERE id = ?").run(firstTier.id);
  assert.equal(repository.completeDemoPayment(payment), "paid");
  assert.deepEqual(repository.getDemoPayment(project.id, firstBacker.id, payment.paymentId), {
    amount: firstTier.amount, reward_title: firstTier.title,
  });
  assert.equal(repository.countUserContributions(secondBacker.id), 1);
  assert.equal(repository.getProjectById(project.id).pledged_amount, updated.pledged_amount);
});

test("user repository creates a unique account and updates its role", () => {
  const user = users.createUser({
    displayName: "Astra Tester",
    email: "tester@astra.local",
    passwordHash: "$2b$12$test.hash.placeholder",
  });

  assert.equal(user.email, "tester@astra.local");
  assert.equal(users.getUserWithPasswordByEmail("TESTER@ASTRA.LOCAL").id, user.id);
  assert.equal(users.promoteToCreator(user.id).role, "creator");
  assert.throws(
    () => users.createUser({ displayName: "Duplicate", email: "tester@astra.local", passwordHash: "hash" }),
    /UNIQUE constraint failed/,
  );
});
