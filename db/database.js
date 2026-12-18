const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const DB_PATH =
  process.env.DB_PATH || path.join(__dirname, "..", "data", "portfolio.db");

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");

db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS categories (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS tags (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS projects (
    id              TEXT PRIMARY KEY,       -- URL-friendly slug (e.g. "my-project")
    name            TEXT NOT NULL,          -- Display name shown to visitors
    text            TEXT NOT NULL DEFAULT '',       -- Short tagline on the grid
    filename        TEXT NOT NULL DEFAULT '',       -- File in /private_downloads/
    image           TEXT NOT NULL DEFAULT '',       -- Project card image URL
    description     TEXT NOT NULL DEFAULT '',       -- Long description on the project page
    sticky          INTEGER NOT NULL DEFAULT 0,     -- 1 pins to the top of the grid
    sort_order      INTEGER NOT NULL DEFAULT 0,     -- Manual display order (lower first)
    note            TEXT NOT NULL DEFAULT '',       -- Optional styled note on the project page
    category_id     TEXT REFERENCES categories(id) ON DELETE SET NULL,
    site_url        TEXT NOT NULL DEFAULT '',       -- Optional project website link
    live_demo       TEXT NOT NULL DEFAULT '',       -- Optional live demo link
    noindex         INTEGER NOT NULL DEFAULT 0,     -- 1 = unlisted/private (direct URL only)
    created_at      TEXT NOT NULL DEFAULT ''        -- ISO-8601 creation timestamp
  );

  CREATE TABLE IF NOT EXISTS project_tags (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tag_id     TEXT NOT NULL REFERENCES tags(id)     ON DELETE CASCADE,
    PRIMARY KEY (project_id, tag_id)
  );

  CREATE TABLE IF NOT EXISTS project_images (
    id         TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    path       TEXT NOT NULL,
    thumb_path TEXT NOT NULL DEFAULT '',   -- Pre-generated thumbnail (when sharp is enabled)
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ''
  );
`);

const ADDED_COLUMNS = {
  categories: { created_at: "TEXT NOT NULL DEFAULT ''" },
  tags: { created_at: "TEXT NOT NULL DEFAULT ''" },
  projects: {
    text: "TEXT NOT NULL DEFAULT ''",
    filename: "TEXT NOT NULL DEFAULT ''",
    image: "TEXT NOT NULL DEFAULT ''",
    description: "TEXT NOT NULL DEFAULT ''",
    sticky: "INTEGER NOT NULL DEFAULT 0",
    sort_order: "INTEGER NOT NULL DEFAULT 0",
    note: "TEXT NOT NULL DEFAULT ''",
    category_id: "TEXT REFERENCES categories(id) ON DELETE SET NULL",
    site_url: "TEXT NOT NULL DEFAULT ''",
    live_demo: "TEXT NOT NULL DEFAULT ''",
    noindex: "INTEGER NOT NULL DEFAULT 0",
    created_at: "TEXT NOT NULL DEFAULT ''",
  },
  project_images: {
    thumb_path: "TEXT NOT NULL DEFAULT ''",
    sort_order: "INTEGER NOT NULL DEFAULT 0",
    created_at: "TEXT NOT NULL DEFAULT ''",
  },
};

function addMissingColumns() {
  for (const [table, columns] of Object.entries(ADDED_COLUMNS)) {
    const existing = new Set(
      db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((c) => c.name),
    );
    for (const [column, definition] of Object.entries(columns)) {
      if (!existing.has(column)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      }
    }
  }
}

const MIGRATIONS = [addMissingColumns];

const currentVersion = db.pragma("user_version", { simple: true });
MIGRATIONS.slice(currentVersion).forEach((migrate, i) => {
  db.transaction(() => {
    migrate();
    db.pragma(`user_version = ${currentVersion + i + 1}`);
  })();
});

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_projects_sort_order ON projects(sort_order);
  CREATE INDEX IF NOT EXISTS idx_projects_category_id ON projects(category_id);
  CREATE INDEX IF NOT EXISTS idx_projects_noindex ON projects(noindex);
  CREATE INDEX IF NOT EXISTS idx_project_tags_tag_id ON project_tags(tag_id);
`);

module.exports = db;
