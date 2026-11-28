const db = require("../db");

const pageSize = 5;

const getUpdatePage = db.transaction((projectId, requestedPage) => {
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM project_updates WHERE project_id = ?").get(projectId);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(requestedPage, totalPages);
  const entries = db.prepare(`
    SELECT updates.id, updates.title, updates.body, updates.created_at, users.display_name AS author_name
    FROM project_updates AS updates
    LEFT JOIN users ON users.id = updates.author_id
    WHERE updates.project_id = ?
    ORDER BY updates.created_at DESC, updates.id DESC
    LIMIT ? OFFSET ?
  `).all(projectId, pageSize, (currentPage - 1) * pageSize);
  return { entries, currentPage, totalPages };
});

function publishUpdate({ projectId, authorId, title, body }) {
  // Check ownership and role at insertion time, including after a concurrent admin edit.
  return db.prepare(`
    INSERT INTO project_updates (project_id, author_id, title, body)
    SELECT p.id, u.id, ?, ? FROM projects AS p
    JOIN users AS u ON u.id = p.owner_id
    WHERE p.id = ? AND u.id = ? AND u.role IN ('creator', 'admin') AND p.status <> 'draft'
    RETURNING id
  `).get(title, body, projectId, authorId);
}

module.exports = { getUpdatePage, publishUpdate };
