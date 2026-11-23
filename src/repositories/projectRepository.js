const db = require("../db");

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
    conditions.push("(LOWER(p.title) LIKE LOWER(?) OR LOWER(p.excerpt) LIKE LOWER(?) OR LOWER(c.name) LIKE LOWER(?))");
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
  insertReward.run(result.lastInsertRowid, "Поддержать проект", "Помочь авторам приблизить идею к воплощению.", 500, "После завершения проекта");
  insertReward.run(result.lastInsertRowid, "Ранний участник", "Поддержка проекта и доступ к материалам о его создании.", 1500, "После завершения проекта");

  return getProjectBySlug(project.slug);
});

function createProject(project) {
  return createProjectTransaction(project);
}

const applyBacking = db.transaction((projectId, userId, amount) => {
  const project = db.prepare("SELECT id, status FROM projects WHERE id = ?").get(projectId);
  if (!project || project.status !== "active") return false;

  const hasBackedBefore = Boolean(db.prepare(`
    SELECT 1 FROM project_contributions
    WHERE project_id = ? AND user_id = ?
    LIMIT 1
  `).get(projectId, userId));
  db.prepare("INSERT INTO project_contributions (project_id, user_id, amount) VALUES (?, ?, ?)").run(projectId, userId, amount);
  db.prepare(`
    UPDATE projects
    SET pledged_amount = pledged_amount + ?, backers_count = backers_count + ?
    WHERE id = ?
  `).run(amount, hasBackedBefore ? 0 : 1, projectId);
  return true;
});

function backProject(projectId, userId, amount) {
  return applyBacking(projectId, userId, amount);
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
      platform = ?, image_url = ?, hero_image_url = ?, goal_amount = ?, pledged_amount = ?,
      backers_count = ?, days_left = ?, status = ?, featured = ?, owner_id = ?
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
    project.goalAmount,
    project.pledgedAmount,
    project.backersCount,
    project.daysLeft,
    project.status,
    project.featured ? 1 : 0,
    project.ownerId || null,
    projectId,
  );
  if (!result.changes) return null;

  db.prepare("DELETE FROM rewards WHERE project_id = ?").run(projectId);
  const insertReward = db.prepare(`
    INSERT INTO rewards (project_id, title, description, amount, estimated_delivery)
    VALUES (?, ?, ?, ?, ?)
  `);
  project.rewards.forEach((reward) => insertReward.run(
    projectId, reward.title, reward.description, reward.amount, reward.estimated_delivery,
  ));
  return getProjectById(projectId);
});

function updateProject(projectId, project) {
  return updateProjectTransaction(projectId, project);
}

module.exports = {
  backProject,
  countProjects,
  countAllProjects,
  countUserContributions,
  createProject,
  deleteProject,
  getCategories,
  getFeaturedProject,
  getLatestProjects,
  getPlatformStats,
  getProjectById,
  getProjectBySlug,
  getProjectsByOwner,
  getUniqueSlug,
  listProjects,
  listProjectsPage,
  listAllProjects,
  setProjectFeatured,
  updateProject,
  updateProjectStatus,
};
