const db = require("../db");
const AppError = require("../errors/AppError");

const projectSelect = `
  SELECT
    p.*,
    c.name AS category_name,
    c.slug AS category_slug,
    u.display_name AS creator_name,
    MIN(100, ROUND((p.pledged_amount * 100.0) / p.goal_amount)) AS progress
  FROM projects p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN users u ON u.id = p.owner_id
`;

function getCategories() {
  return db.prepare(`
    SELECT c.*, COUNT(p.id) AS projects_count
    FROM categories c
    LEFT JOIN projects p ON p.category_id = c.id AND p.status = 'active'
    GROUP BY c.id
    ORDER BY c.sort_order, c.name
  `).all();
}

function buildProjectFilters({ query = "", category = "" } = {}) {
  const conditions = ["p.status = 'active'"];
  const parameters = [];

  if (query.trim()) {
    conditions.push("(UNICODE_LOWER(p.title) LIKE UNICODE_LOWER(?) OR UNICODE_LOWER(p.excerpt) LIKE UNICODE_LOWER(?) OR UNICODE_LOWER(c.name) LIKE UNICODE_LOWER(?))");
    const searchTerm = `%${query.trim()}%`;
    parameters.push(searchTerm, searchTerm, searchTerm);
  }

  if (category.trim()) {
    conditions.push("c.slug = ?");
    parameters.push(category.trim());
  }

  return { conditions, parameters };
}

function getFeaturedProject() {
  return db.prepare(`${projectSelect} WHERE p.featured = 1 AND p.status = 'active' GROUP BY p.id ORDER BY p.created_at DESC LIMIT 1`).get();
}

function getLatestProjects(limit = 3) {
  return db.prepare(`${projectSelect} WHERE p.status = 'active' GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC LIMIT ?`).all(limit);
}

function listProjects({ query = "", category = "", sort = "new", limit, offset = 0 } = {}) {
  const { conditions, parameters } = buildProjectFilters({ query, category });
  const orderBy = {
    recommended: "p.featured DESC, p.backers_count DESC, p.created_at DESC, p.id DESC",
    new: "p.created_at DESC, p.id DESC",
    popular: "p.backers_count DESC, p.pledged_amount DESC, p.id DESC",
    funded: "progress DESC, p.backers_count DESC, p.id DESC",
    ending: "p.days_left ASC, p.id DESC",
  }[sort] || "p.created_at DESC, p.id DESC";
  let paginationSql = "";

  if (limit !== undefined) {
    if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0) {
      throw new RangeError("Project pagination requires a positive limit and a non-negative offset.");
    }
    paginationSql = " LIMIT ? OFFSET ?";
    parameters.push(limit, offset);
  }

  return db.prepare(`
    ${projectSelect}
    WHERE ${conditions.join(" AND ")}
    GROUP BY p.id
    ORDER BY ${orderBy}${paginationSql}
  `).all(...parameters);
}

function countProjects({ query = "", category = "" } = {}) {
  const { conditions, parameters } = buildProjectFilters({ query, category });
  return db.prepare(`
    SELECT COUNT(*) AS total
    FROM projects p
    JOIN categories c ON c.id = p.category_id
    WHERE ${conditions.join(" AND ")}
  `).get(...parameters).total;
}

function getProjectBySlug(slug) {
  const project = db.prepare(`${projectSelect} WHERE p.slug = ? GROUP BY p.id LIMIT 1`).get(slug);
  if (!project) return null;

  project.rewards = db.prepare("SELECT * FROM rewards WHERE project_id = ? ORDER BY amount").all(project.id);
  return project;
}

function getProjectById(id) {
  const project = db.prepare(`${projectSelect} WHERE p.id = ? GROUP BY p.id LIMIT 1`).get(id);
  if (!project) return null;
  project.rewards = db.prepare("SELECT * FROM rewards WHERE project_id = ? ORDER BY amount").all(project.id);
  return project;
}

function getProjectsByOwner(userId) {
  return db.prepare(`${projectSelect} WHERE p.owner_id = ? GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC`).all(userId);
}

function getPlatformStats() {
  return db.prepare(`
    SELECT
      COUNT(*) AS projects_count,
      COALESCE(SUM(pledged_amount), 0) AS pledged_total,
      COALESCE(SUM(backers_count), 0) AS backers_total
    FROM projects
    WHERE status = 'active'
  `).get();
}

function getUniqueSlug(baseSlug) {
  const rootSlug = baseSlug || "new-world";
  let slug = rootSlug;
  let suffix = 2;
  const exists = db.prepare("SELECT 1 FROM projects WHERE slug = ?");

  while (exists.get(slug)) {
    slug = `${rootSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

const defaultProjectRewards = [
  { title: "Поддержать проект", description: "Помочь авторам приблизить идею к воплощению.", amount: 500, estimated_delivery: "После завершения проекта" },
  { title: "Ранний участник", description: "Поддержка проекта и доступ к материалам о его создании.", amount: 1500, estimated_delivery: "После завершения проекта" },
];

const createProjectTransaction = db.transaction((project) => {
  const result = db.prepare(`
    INSERT INTO projects (
      category_id, slug, title, subtitle, excerpt, description, platform,
      image_url, hero_image_url, goal_amount, pledged_amount, backers_count, days_left, owner_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 45, ?)
  `).run(
    project.categoryId,
    project.slug,
    project.title,
    project.subtitle,
    project.excerpt,
    project.description,
    project.platform,
    project.imageUrl,
    project.heroImageUrl,
    project.goalAmount,
    project.ownerId || null,
  );

  const insertReward = db.prepare("INSERT INTO rewards (project_id, title, description, amount, estimated_delivery) VALUES (?, ?, ?, ?, ?)");
  const rewards = project.rewards?.length ? project.rewards : defaultProjectRewards;
  for (const reward of rewards) {
    insertReward.run(result.lastInsertRowid, reward.title, reward.description, reward.amount, reward.estimated_delivery);
  }

  return getProjectBySlug(project.slug);
});

function createProject(project) {
  return createProjectTransaction(project);
}

function isFundingOpen(project) {
  return project?.status === "active" && project.days_left > 0;
}

function getDemoPayment(projectId, userId, paymentId) {
  return db.prepare(`
    SELECT amount, demo_reward_title AS reward_title
    FROM project_contributions
    WHERE project_id = ? AND user_id = ? AND demo_payment_id = ?
  `).get(projectId, userId, paymentId);
}

function getDemoRewardPurchase(projectId, userId, rewardId) {
  return db.prepare(`
    SELECT demo_payment_id FROM project_contributions
    WHERE project_id = ? AND user_id = ? AND demo_reward_id = ?
  `).pluck().get(projectId, userId, rewardId);
}

function getDemoRewardPurchases(projectId, userId) {
  const rows = db.prepare(`
    SELECT demo_reward_id, demo_payment_id FROM project_contributions
    WHERE project_id = ? AND user_id = ? AND demo_reward_id IS NOT NULL
  `).all(projectId, userId);
  return new Map(rows.map(({ demo_reward_id, demo_payment_id }) => [demo_reward_id, demo_payment_id]));
}

const applyDemoPayment = db.transaction(({ projectId, userId, rewardId, quotedAmount, paymentId }) => {
  // A retry returns the existing receipt, even if the reward or campaign has changed since then.
  if (getDemoPayment(projectId, userId, paymentId)) return "paid";
  if (getDemoRewardPurchase(projectId, userId, rewardId)) return "already_purchased";

  const project = db.prepare("SELECT status, days_left FROM projects WHERE id = ?").get(projectId);
  if (!isFundingOpen(project)) return "closed";

  const reward = db.prepare("SELECT title, amount FROM rewards WHERE id = ? AND project_id = ?").get(rewardId, projectId);
  if (!reward || reward.amount !== quotedAmount) return "reward_changed";

  const hasBackedBefore = Boolean(db.prepare(`
    SELECT 1 FROM project_contributions
    WHERE project_id = ? AND user_id = ?
    LIMIT 1
  `).get(projectId, userId));
  db.prepare(`
    INSERT INTO project_contributions (project_id, user_id, amount, demo_payment_id, demo_reward_title, demo_reward_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(projectId, userId, reward.amount, paymentId, reward.title, rewardId);
  db.prepare(`
    UPDATE projects
    SET pledged_amount = pledged_amount + ?, backers_count = backers_count + ?
    WHERE id = ?
  `).run(reward.amount, hasBackedBefore ? 0 : 1, projectId);
  return "paid";
});

function completeDemoPayment(details) {
  return applyDemoPayment.immediate(details);
}

function countUserContributions(userId) {
  return db.prepare("SELECT COUNT(*) AS count FROM project_contributions WHERE user_id = ?").get(userId).count;
}

function listAllProjects() {
  return db.prepare(`
    ${projectSelect}
    GROUP BY p.id
    ORDER BY p.created_at DESC, p.id DESC
  `).all();
}

function countAllProjects(query = "") {
  const search = String(query).trim();
  if (!search) return db.prepare("SELECT COUNT(*) AS count FROM projects").get().count;
  return db.prepare(`
    SELECT COUNT(*) AS count FROM projects
    WHERE UNICODE_LOWER(title) LIKE UNICODE_LOWER(?) OR CAST(id AS TEXT) LIKE ?
  `).get(`%${search}%`, `${search}%`).count;
}

function listProjectsPage({ query = "", limit = 10, offset = 0 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError("Project pagination requires a positive limit and a non-negative offset.");
  }
  const search = String(query).trim();
  const where = search ? "WHERE UNICODE_LOWER(p.title) LIKE UNICODE_LOWER(?) OR CAST(p.id AS TEXT) LIKE ?" : "";
  const parameters = search ? [`%${search}%`, `${search}%`, limit, offset] : [limit, offset];
  return db.prepare(`
    ${projectSelect}
    ${where}
    GROUP BY p.id
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT ? OFFSET ?
  `).all(...parameters);
}

function updateProjectStatus(projectId, status) {
  if (!["draft", "active", "funded", "closed"].includes(status)) throw new RangeError("Недопустимый статус проекта.");
  return db.prepare("UPDATE projects SET status = ? WHERE id = ?").run(status, projectId).changes > 0;
}

function setProjectFeatured(projectId, featured) {
  return db.prepare("UPDATE projects SET featured = ? WHERE id = ?").run(featured ? 1 : 0, projectId).changes > 0;
}

function deleteProject(projectId) {
  return db.prepare("DELETE FROM projects WHERE id = ?").run(projectId).changes > 0;
}

const updateProjectTransaction = db.transaction((projectId, project) => {
  const result = db.prepare(`
    UPDATE projects SET
      category_id = ?, slug = ?, title = ?, subtitle = ?, excerpt = ?, description = ?,
      platform = ?, image_url = ?, hero_image_url = ?, days_left = ?, status = ?, featured = ?, owner_id = ?
    WHERE id = ?
  `).run(
    project.categoryId,
    project.slug,
    project.title,
    project.subtitle,
    project.excerpt,
    project.description,
    project.platform,
    project.imageUrl,
    project.heroImageUrl,
    project.daysLeft,
    project.status,
    project.featured ? 1 : 0,
    project.ownerId || null,
    projectId,
  );
  if (!result.changes) return null;

  const currentRewards = db.prepare("SELECT id FROM rewards WHERE project_id = ?").pluck().all(projectId);
  const insertReward = db.prepare(`
    INSERT INTO rewards (project_id, title, description, amount, estimated_delivery)
    VALUES (?, ?, ?, ?, ?)
  `);
  const updateReward = db.prepare(`
    UPDATE rewards SET title = ?, description = ?, amount = ?, estimated_delivery = ? WHERE id = ? AND project_id = ?
  `);
  const retained = new Set();
  for (const reward of project.rewards) {
    const values = [reward.title, reward.description, reward.amount, reward.estimated_delivery];
    if (!reward.id) insertReward.run(projectId, ...values);
    else {
      if (!updateReward.run(...values, reward.id, projectId).changes) {
        throw new AppError("Список наград изменился. Обновите страницу.", 409, "REWARDS_CHANGED");
      }
      retained.add(reward.id);
    }
  }
  const deleteReward = db.prepare("DELETE FROM rewards WHERE id = ?");
  for (const rewardId of currentRewards) {
    if (!retained.has(rewardId)) deleteReward.run(rewardId);
  }
  return getProjectById(projectId);
});

function updateProject(projectId, project) {
  return updateProjectTransaction(projectId, project);
}

module.exports = {
  completeDemoPayment,
  countProjects,
  countAllProjects,
  countUserContributions,
  createProject,
  deleteProject,
  getCategories,
  getDemoPayment,
  getDemoRewardPurchase,
  getDemoRewardPurchases,
  getFeaturedProject,
  getLatestProjects,
  getPlatformStats,
  getProjectById,
  getProjectBySlug,
  getProjectsByOwner,
  getUniqueSlug,
  isFundingOpen,
  listProjects,
  listProjectsPage,
  listAllProjects,
  setProjectFeatured,
  updateProject,
  updateProjectStatus,
};
