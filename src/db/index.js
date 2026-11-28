const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const seedDemoCatalog = require("./demoCatalog");

const projectRoot = path.resolve(__dirname, "../..");
const configuredPath = process.env.DATABASE_PATH || "./data/astra.sqlite";
const databasePath = path.resolve(projectRoot, configuredPath);

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
db.function("UNICODE_LOWER", (value) => String(value || "").toLocaleLowerCase("ru-RU"));

db.exec(`
  CREATE TABLE IF NOT EXISTS app_migrations (
    name TEXT PRIMARY KEY NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'creator', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL,
    description TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT 'PC',
    image_url TEXT NOT NULL,
    hero_image_url TEXT NOT NULL,
    goal_amount INTEGER NOT NULL CHECK(goal_amount > 0),
    pledged_amount INTEGER NOT NULL DEFAULT 0 CHECK(pledged_amount >= 0),
    backers_count INTEGER NOT NULL DEFAULT 0 CHECK(backers_count >= 0),
    days_left INTEGER NOT NULL DEFAULT 30 CHECK(days_left >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft', 'active', 'funded', 'closed')),
    featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0, 1)),
    owner_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS project_contributions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    demo_payment_id TEXT,
    demo_reward_title TEXT,
    demo_reward_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    estimated_delivery TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS project_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    author_id INTEGER,
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100),
    body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 3000),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE INDEX IF NOT EXISTS idx_project_updates_feed ON project_updates(project_id, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_project_updates_author ON project_updates(author_id);
  CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category_id);
  CREATE INDEX IF NOT EXISTS idx_projects_status_created ON projects(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_projects_featured ON projects(featured, status);
  CREATE INDEX IF NOT EXISTS idx_project_contributions_project_user ON project_contributions(project_id, user_id);
  CREATE INDEX IF NOT EXISTS idx_project_contributions_user ON project_contributions(user_id);

  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
`);

const userColumns = db.prepare("PRAGMA table_info(users)").all();
const creatorProfileColumns = [
["creator_specialization", "TEXT NOT NULL DEFAULT ''"],
["creator_bio", "TEXT NOT NULL DEFAULT ''"],
["creator_portfolio_url", "TEXT NOT NULL DEFAULT ''"],
["creator_confirmed_at", "TEXT"],
];
creatorProfileColumns.forEach(([name, definition]) => {
if (!userColumns.some((column) => column.name === name)) {
  db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
}
});

const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
if (!projectColumns.some((column) => column.name === "owner_id")) {
  db.exec("ALTER TABLE projects ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
}

db.transaction(() => {
  const columns = db.prepare("PRAGMA table_info(project_contributions)").all();
  for (const [name, type] of [["demo_payment_id", "TEXT"], ["demo_reward_title", "TEXT"], ["demo_reward_id", "INTEGER"]]) {
    if (!columns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE project_contributions ADD COLUMN ${name} ${type}`);
    }
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_project_contributions_demo_payment
    ON project_contributions(demo_payment_id) WHERE demo_payment_id IS NOT NULL
  `);
  // Keep the reward ID on receipts even if the reward is removed from the project.
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_project_contributions_demo_reward
    ON project_contributions(project_id, user_id, demo_reward_id) WHERE demo_reward_id IS NOT NULL
  `);

  const migration = "demo-reward-purchases-v1";
  if (db.prepare("SELECT 1 FROM app_migrations WHERE name = ?").get(migration)) return;
  // Old receipts stored the title and amount, but no reward ID. Link only identifiable
  // rewards, keeping all receipts and totals if a user already made duplicate purchases.
  db.exec(`
    WITH matches AS (
      SELECT c.id, c.project_id, c.user_id,
        CASE WHEN COUNT(*) = 1 THEN MIN(r.id)
             WHEN SUM(r.amount = c.amount) = 1 THEN MAX(CASE WHEN r.amount = c.amount THEN r.id END)
        END AS reward_id
      FROM project_contributions c JOIN rewards r ON r.project_id = c.project_id AND r.title = c.demo_reward_title
      WHERE c.demo_payment_id IS NOT NULL AND c.demo_reward_id IS NULL
      GROUP BY c.id
    ), first_purchases AS (
      SELECT MIN(id) AS id, project_id, user_id, reward_id
      FROM matches WHERE reward_id IS NOT NULL GROUP BY project_id, user_id, reward_id
    )
    UPDATE project_contributions AS c
    SET demo_reward_id = first.reward_id
    FROM first_purchases AS first
    WHERE c.id = first.id AND NOT EXISTS (
      SELECT 1 FROM project_contributions existing
      WHERE existing.project_id = first.project_id AND existing.user_id = first.user_id
        AND existing.demo_reward_id = first.reward_id
    )
  `);
  db.prepare("INSERT INTO app_migrations (name) VALUES (?)").run(migration);
}).immediate();

seedDemoCatalog(db);

function seedTestAdmin() {
  const existing = db.prepare("SELECT id FROM users WHERE display_name = ? COLLATE NOCASE OR email = ? COLLATE NOCASE").get("Yoshimru", "yoshimru@astra.local");
  const passwordHash = bcrypt.hashSync("test", 12);
  if (existing) {
    db.prepare(`
      UPDATE users
      SET display_name = 'Yoshimru', email = 'yoshimru@astra.local', password_hash = ?, role = 'admin'
      WHERE id = ?
    `).run(passwordHash, existing.id);
  } else {
    db.prepare(`
      INSERT INTO users (display_name, email, password_hash, role)
      VALUES ('Yoshimru', 'yoshimru@astra.local', ?, 'admin')
    `).run(passwordHash);
  }
}

seedTestAdmin();

module.exports = db;
