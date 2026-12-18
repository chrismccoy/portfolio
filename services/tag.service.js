const crypto = require("crypto");
const db = require("../db/database");
const { slugify } = require("../lib/slug");

const stmtGetAll = db.prepare("SELECT * FROM tags ORDER BY name ASC");
const stmtGetListed = db.prepare(`
  SELECT DISTINCT t.* FROM tags t
  JOIN project_tags pt ON pt.tag_id = t.id
  JOIN projects p ON p.id = pt.project_id AND p.noindex = 0
  ORDER BY t.name ASC
`);
const stmtDeleteOrphans = db.prepare(
  "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM project_tags)",
);
const stmtGetForProjects = db.prepare(`
  SELECT pt.project_id AS projectId, t.*
  FROM project_tags pt
  JOIN tags t ON t.id = pt.tag_id
  WHERE pt.project_id IN (SELECT value FROM json_each(?))
  ORDER BY t.name ASC
`);
const stmtGetBySlug = db.prepare("SELECT * FROM tags WHERE id = ?");
const stmtInsertTag = db.prepare(
  "INSERT OR IGNORE INTO tags (id, name, created_at) VALUES (@id, @name, @created_at)",
);

const stmtGetForProject = db.prepare(`
  SELECT t.* FROM tags t
  JOIN project_tags pt ON pt.tag_id = t.id
  WHERE pt.project_id = ?
  ORDER BY t.name ASC
`);

const stmtDeleteJoins = db.prepare(
  "DELETE FROM project_tags WHERE project_id = ?",
);
const stmtInsertJoin = db.prepare(
  "INSERT OR IGNORE INTO project_tags (project_id, tag_id) VALUES (?, ?)",
);

const TAG_SELECT = `
  SELECT p.*, c.name AS category_name
  FROM projects p
  LEFT JOIN categories c ON p.category_id = c.id
  JOIN project_tags pt ON pt.project_id = p.id
  WHERE pt.tag_id = ? AND p.noindex = 0
  ORDER BY p.sticky DESC, p.sort_order ASC, p.rowid ASC
`;
const stmtGetProjectsByTag = db.prepare(TAG_SELECT);
const stmtGetProjectsByTagPage = db.prepare(`${TAG_SELECT} LIMIT ? OFFSET ?`);
const stmtCountProjectsByTag = db.prepare(`
  SELECT COUNT(*) AS n
  FROM projects p
  JOIN project_tags pt ON pt.project_id = p.id
  WHERE pt.tag_id = ? AND p.noindex = 0
`);

function parseNames(rawNames) {
  const list = Array.isArray(rawNames)
    ? rawNames.filter((n) => typeof n === "string")
    : String(rawNames || "").split(",");
  return list.map((n) => n.trim()).filter(Boolean);
}

function tagId(name) {
  const slug = slugify(name);
  if (slug) return slug;
  const digest = crypto
    .createHash("sha1")
    .update(name.toLowerCase())
    .digest("hex");
  return `tag-${digest.slice(0, 10)}`;
}

function getAllTags() {
  return stmtGetAll.all();
}

function getListedTags() {
  return stmtGetListed.all();
}

function deleteOrphanTags() {
  return stmtDeleteOrphans.run().changes;
}

function getTagBySlug(slug) {
  return stmtGetBySlug.get(slug);
}

function getTagsForProject(projectId) {
  return stmtGetForProject.all(projectId);
}

function getTagsForProjects(projectIds) {
  if (!projectIds || projectIds.length === 0) return {};
  const rows = stmtGetForProjects.all(JSON.stringify(projectIds.map(String)));
  const map = {};
  for (const row of rows) {
    const { projectId, ...tag } = row;
    (map[projectId] = map[projectId] || []).push(tag);
  }
  return map;
}

const setProjectTags = db.transaction((projectId, rawNames) => {
  const names = parseNames(rawNames);
  const now = new Date().toISOString();
  const seen = new Set();
  stmtDeleteJoins.run(projectId);
  for (const name of names) {
    const id = tagId(name);
    if (seen.has(id)) continue;
    seen.add(id);
    stmtInsertTag.run({ id, name, created_at: now });
    stmtInsertJoin.run(projectId, id);
  }
  deleteOrphanTags();
});

function getProjectsByTag(tagId) {
  return stmtGetProjectsByTag.all(tagId);
}

function getProjectsByTagPage(tagId, limit, offset) {
  return stmtGetProjectsByTagPage.all(tagId, limit, offset);
}

function countProjectsByTag(tagId) {
  return stmtCountProjectsByTag.get(tagId).n;
}

module.exports = {
  getAllTags,
  getListedTags,
  getTagBySlug,
  getTagsForProject,
  getTagsForProjects,
  setProjectTags,
  deleteOrphanTags,
  getProjectsByTag,
  getProjectsByTagPage,
  countProjectsByTag,
};
