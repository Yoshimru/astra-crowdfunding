const test = require("node:test");
const assert = require("node:assert/strict");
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

test("database seeds categories and projects", () => {
  assert.equal(repository.getCategories().length, 14);
  assert.ok(repository.listProjects().length >= 14);
  assert.equal(repository.getFeaturedProject().slug, "echoes-of-astralis");
  assert.equal(repository.listProjects({ category: "comics" })[0].slug, "night-city-comics");
  assert.equal(repository.listProjects({ sort: "recommended" })[0].slug, "echoes-of-astralis");
});

test("project pagination applies a stable limit and counts the active filtered results", () => {
  const allProjects = repository.listProjects({ sort: "new" });
  const firstPage = repository.listProjects({ sort: "new", limit: 4, offset: 0 });
  const secondPage = repository.listProjects({ sort: "new", limit: 4, offset: 4 });
  const comics = repository.listProjects({ category: "comics" });

  assert.deepEqual(firstPage.map((project) => project.id), allProjects.slice(0, 4).map((project) => project.id));
  assert.deepEqual(secondPage.map((project) => project.id), allProjects.slice(4, 8).map((project) => project.id));
  assert.equal(repository.countProjects({ category: "comics" }), comics.length);
  assert.equal(repository.countProjects({ query: "Комиксы", category: "comics" }), comics.length);
  assert.equal(repository.countProjects({ query: "нет такого проекта" }), 0);
  assert.throws(() => repository.listProjects({ limit: 0 }), RangeError);
});

test("repeated contributions from one user increase funds but count as one backer", () => {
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
  assert.equal(repository.backProject(project.id, firstBacker.id, 500), true);
  assert.equal(repository.backProject(project.id, firstBacker.id, 250), true);
  assert.equal(repository.backProject(project.id, secondBacker.id, 125), true);

  const updated = repository.getProjectBySlug(project.slug);
  assert.equal(updated.pledged_amount, 875);
  assert.equal(updated.backers_count, 2);
  assert.equal(repository.countUserContributions(firstBacker.id), 2);
  assert.equal(repository.countUserContributions(secondBacker.id), 1);

  repository.updateProjectStatus(project.id, "closed");
  assert.equal(repository.backProject(project.id, secondBacker.id, 250), false);
  assert.equal(repository.countUserContributions(secondBacker.id), 1);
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
