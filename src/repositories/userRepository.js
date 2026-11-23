const db = require("../db");

function getUserById(id) {
  return db.prepare(`
    SELECT id, display_name, email, role, created_at, creator_specialization,
      creator_bio, creator_portfolio_url, creator_confirmed_at
    FROM users WHERE id = ?
  `).get(id);
}

function getUserWithPasswordByEmail(email) {
  return db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE").get(email);
}

function getUserForLogin(identifier) {
  const value = String(identifier || "").trim();
  return db.prepare(`
    SELECT * FROM users
    WHERE email = ? COLLATE NOCASE OR display_name = ? COLLATE NOCASE
    LIMIT 1
  `).get(value, value);
}

function createUser({ displayName, email, passwordHash }) {
  const result = db.prepare(`
    INSERT INTO users (display_name, email, password_hash)
    VALUES (?, ?, ?)
  `).run(displayName, email, passwordHash);

  return getUserById(result.lastInsertRowid);
}

function promoteToCreator(userId) {
  db.prepare("UPDATE users SET role = 'creator' WHERE id = ? AND role = 'user'").run(userId);
  return getUserById(userId);
}

function updateDisplayName(userId, displayName) {
  db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(displayName, userId);
  return getUserById(userId);
}

function listUsers() {
  return db.prepare(`
    SELECT u.id, u.display_name, u.email, u.role, u.created_at,
      COUNT(p.id) AS projects_count
    FROM users u
    LEFT JOIN projects p ON p.owner_id = u.id
    GROUP BY u.id
    ORDER BY u.created_at DESC, u.id DESC
  `).all();
}

function countUsers(query = "") {
  const search = String(query).trim();
  if (!search) return db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
  const pattern = `%${search.toLowerCase()}%`;
  const idPattern = `${search}%`;
  return db.prepare(`
    SELECT COUNT(*) AS count FROM users
    WHERE UNICODE_LOWER(display_name) LIKE ? OR CAST(id AS TEXT) LIKE ?
  `).get(pattern, idPattern).count;
}

function listUsersPage({ query = "", limit = 10, offset = 0 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError("User pagination requires a positive limit and a non-negative offset.");
  }
  const search = String(query).trim();
  const where = search ? "WHERE UNICODE_LOWER(u.display_name) LIKE ? OR CAST(u.id AS TEXT) LIKE ?" : "";
  const parameters = search ? [`%${search.toLocaleLowerCase("ru-RU")}%`, `${search}%`, limit, offset] : [limit, offset];
  return db.prepare(`
    SELECT u.id, u.display_name, u.email, u.role, u.created_at,
      COUNT(p.id) AS projects_count
    FROM users u
    LEFT JOIN projects p ON p.owner_id = u.id
    ${where}
    GROUP BY u.id
    ORDER BY u.created_at DESC, u.id DESC
    LIMIT ? OFFSET ?
  `).all(...parameters);
}

function updateRole(userId, role) {
  if (!["user", "creator", "admin"].includes(role)) throw new RangeError("Недопустимая роль пользователя.");
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);
  return getUserById(userId);
}

function deleteUser(userId) {
  return db.prepare("DELETE FROM users WHERE id = ?").run(userId).changes > 0;
}

function updateProfile(userId, { displayName, email, passwordHash, role }) {
  const result = passwordHash
    ? db.prepare(`
      UPDATE users SET display_name = ?, email = ?, password_hash = ?, role = ?
      WHERE id = ?
    `).run(displayName, email, passwordHash, role, userId)
    : db.prepare(`
      UPDATE users SET display_name = ?, email = ?, role = ?
      WHERE id = ?
    `).run(displayName, email, role, userId);
  return result.changes > 0 ? getUserById(userId) : null;
}

function applyForCreator(userId, { specialization, bio, portfolioUrl }) {
  return db.prepare(`
    UPDATE users SET role = 'creator', creator_specialization = ?, creator_bio = ?,
      creator_portfolio_url = ?, creator_confirmed_at = CURRENT_TIMESTAMP
    WHERE id = ? AND role = 'user'
  `).run(specialization, bio, portfolioUrl, userId).changes > 0;
}

module.exports = {
  applyForCreator,
  createUser,
  countUsers,
  deleteUser,
  getUserById,
  getUserForLogin,
  getUserWithPasswordByEmail,
  listUsers,
  listUsersPage,
  promoteToCreator,
  updateDisplayName,
  updateProfile,
  updateRole,
};
