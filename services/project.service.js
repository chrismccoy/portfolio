const db = require("../db/database");
const tagService = require("./tag.service");

const SELECT_BASE = `
  SELECT p.*, c.name AS category_name
  FROM projects p
  LEFT JOIN categories c ON p.category_id = c.id
`;
const ADMIN_ORDER = "ORDER BY p.sort_order ASC, p.rowid ASC";
const LISTED_ORDER = "ORDER BY p.sticky DESC, p.sort_order ASC, p.rowid ASC";
const WHERE_CATEGORY = "WHERE p.category_id = ?";
const WHERE_UNCATEGORIZED = "WHERE p.category_id IS NULL";
const WHERE_LISTED = "WHERE p.noindex = 0";
const WHERE_CATEGORY_LISTED = "WHERE p.category_id = ? AND p.noindex = 0";

const stmtGetAll = db.prepare(`${SELECT_BASE} ${ADMIN_ORDER}`);
const stmtGetAllByCategory = db.prepare(
  `${SELECT_BASE} ${WHERE_CATEGORY} ${ADMIN_ORDER}`,
);
const stmtGetAllUncategorized = db.prepare(
  `${SELECT_BASE} ${WHERE_UNCATEGORIZED} ${ADMIN_ORDER}`,
);
const stmtGetListed = db.prepare(
  `${SELECT_BASE} ${WHERE_LISTED} ${LISTED_ORDER}`,
);
const stmtGetListedByCategory = db.prepare(
  `${SELECT_BASE} ${WHERE_CATEGORY_LISTED} ${LISTED_ORDER}`,
);

const SEARCH = "(p.name LIKE @like ESCAPE '\\' OR p.id LIKE @like ESCAPE '\\')";
const stmtSearchAll = db.prepare(
  `${SELECT_BASE} WHERE ${SEARCH} ${ADMIN_ORDER}`,
);
const stmtSearchByCategory = db.prepare(
  `${SELECT_BASE} WHERE p.category_id = @category AND ${SEARCH} ${ADMIN_ORDER}`,
);
const stmtSearchUncategorized = db.prepare(
  `${SELECT_BASE} WHERE p.category_id IS NULL AND ${SEARCH} ${ADMIN_ORDER}`,
);

function makeLike(term) {
  return `%${term.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
}

const LIMIT = "LIMIT ? OFFSET ?";
const LIMIT_NAMED = "LIMIT @limit OFFSET @offset";

const stmtGetListedPage = db.prepare(
  `${SELECT_BASE} ${WHERE_LISTED} ${LISTED_ORDER} ${LIMIT}`,
);
const stmtGetListedByCategoryPage = db.prepare(
  `${SELECT_BASE} ${WHERE_CATEGORY_LISTED} ${LISTED_ORDER} ${LIMIT}`,
);
const stmtCountListed = db.prepare(
  "SELECT COUNT(*) AS n FROM projects p WHERE p.noindex = 0",
);
const stmtCountListedByCategory = db.prepare(
  "SELECT COUNT(*) AS n FROM projects p WHERE p.category_id = ? AND p.noindex = 0",
);

const stmtGetAllPage = db.prepare(`${SELECT_BASE} ${ADMIN_ORDER} ${LIMIT}`);
const stmtGetAllByCategoryPage = db.prepare(
  `${SELECT_BASE} ${WHERE_CATEGORY} ${ADMIN_ORDER} ${LIMIT}`,
);
const stmtGetAllUncategorizedPage = db.prepare(
  `${SELECT_BASE} ${WHERE_UNCATEGORIZED} ${ADMIN_ORDER} ${LIMIT}`,
);
const stmtSearchAllPage = db.prepare(
  `${SELECT_BASE} WHERE ${SEARCH} ${ADMIN_ORDER} ${LIMIT_NAMED}`,
);
const stmtSearchByCategoryPage = db.prepare(
  `${SELECT_BASE} WHERE p.category_id = @category AND ${SEARCH} ${ADMIN_ORDER} ${LIMIT_NAMED}`,
);
const stmtSearchUncategorizedPage = db.prepare(
  `${SELECT_BASE} WHERE p.category_id IS NULL AND ${SEARCH} ${ADMIN_ORDER} ${LIMIT_NAMED}`,
);
const stmtCountAll = db.prepare("SELECT COUNT(*) AS n FROM projects");
const stmtCountAllByCategory = db.prepare(
  "SELECT COUNT(*) AS n FROM projects WHERE category_id = ?",
);
const stmtCountAllUncategorized = db.prepare(
  "SELECT COUNT(*) AS n FROM projects WHERE category_id IS NULL",
);
const stmtCountSearchAll = db.prepare(
  `SELECT COUNT(*) AS n FROM projects p WHERE ${SEARCH}`,
);
const stmtCountSearchByCategory = db.prepare(
  `SELECT COUNT(*) AS n FROM projects p WHERE p.category_id = @category AND ${SEARCH}`,
);
const stmtCountSearchUncategorized = db.prepare(
  `SELECT COUNT(*) AS n FROM projects p WHERE p.category_id IS NULL AND ${SEARCH}`,
);

const stmtGetById = db.prepare(`${SELECT_BASE} WHERE p.id = ?`);

const stmtMinSortOrder = db.prepare(
  "SELECT MIN(sort_order) AS min FROM projects",
);

const stmtInsert = db.prepare(`
  INSERT INTO projects (id, name, text, filename, image, description, sticky, sort_order, created_at, category_id, note, site_url, live_demo, noindex)
  VALUES (@id, @name, @text, @filename, @image, @description, @sticky, @sort_order, @created_at, @category_id, @note, @site_url, @live_demo, @noindex)
`);

const stmtUpdate = db.prepare(`
  UPDATE projects
  SET name = @name, text = @text,
      filename = @filename, image = @image, description = @description,
      sticky = @sticky, category_id = @category_id, note = @note,
      site_url = @site_url, live_demo = @live_demo, noindex = @noindex
  WHERE id = @id
`);

const stmtSetSortOrder = db.prepare(
  "UPDATE projects SET sort_order = ? WHERE id = ?",
);

const stmtDelete = db.prepare("DELETE FROM projects WHERE id = ?");

const stmtCountByFilename = db.prepare(
  "SELECT COUNT(*) AS n FROM projects WHERE filename = ?",
);

function getAllProjects(categoryId, q) {
  const term = (q || "").trim();
  if (term) {
    const like = makeLike(term);
    if (categoryId === "uncategorized")
      return stmtSearchUncategorized.all({ like });
    if (categoryId)
      return stmtSearchByCategory.all({ category: categoryId, like });
    return stmtSearchAll.all({ like });
  }
  if (categoryId === "uncategorized") return stmtGetAllUncategorized.all();
  if (categoryId) return stmtGetAllByCategory.all(categoryId);
  return stmtGetAll.all();
}

function getAllProjectsPage(categoryId, q, limit, offset) {
  const term = (q || "").trim();
  if (term) {
    const like = makeLike(term);
    if (categoryId === "uncategorized") {
      return stmtSearchUncategorizedPage.all({ like, limit, offset });
    }
    if (categoryId) {
      return stmtSearchByCategoryPage.all({
        category: categoryId,
        like,
        limit,
        offset,
      });
    }
    return stmtSearchAllPage.all({ like, limit, offset });
  }
  if (categoryId === "uncategorized")
    return stmtGetAllUncategorizedPage.all(limit, offset);
  if (categoryId)
    return stmtGetAllByCategoryPage.all(categoryId, limit, offset);
  return stmtGetAllPage.all(limit, offset);
}

function countAllProjects(categoryId, q) {
  const term = (q || "").trim();
  if (term) {
    const like = makeLike(term);
    if (categoryId === "uncategorized")
      return stmtCountSearchUncategorized.get({ like }).n;
    if (categoryId)
      return stmtCountSearchByCategory.get({ category: categoryId, like }).n;
    return stmtCountSearchAll.get({ like }).n;
  }
  if (categoryId === "uncategorized") return stmtCountAllUncategorized.get().n;
  if (categoryId) return stmtCountAllByCategory.get(categoryId).n;
  return stmtCountAll.get().n;
}

function getListedProjects(categoryId) {
  return categoryId
    ? stmtGetListedByCategory.all(categoryId)
    : stmtGetListed.all();
}

function getListedProjectsPage(categoryId, limit, offset) {
  return categoryId
    ? stmtGetListedByCategoryPage.all(categoryId, limit, offset)
    : stmtGetListedPage.all(limit, offset);
}

function countListedProjects(categoryId) {
  return categoryId
    ? stmtCountListedByCategory.get(categoryId).n
    : stmtCountListed.get().n;
}

function getProjectById(id) {
  return stmtGetById.get(id);
}

function createProject(project) {
  const { min } = stmtMinSortOrder.get();
  const defaults = {
    id: undefined,
    name: undefined,
    text: "",
    filename: "",
    image: "",
    description: "",
    sticky: 0,
    category_id: null,
    note: "",
    site_url: "",
    live_demo: "",
    noindex: 0,
    created_at: new Date().toISOString(),
  };
  const record = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    record[key] = project[key] ?? fallback;
  }
  record.sort_order = min === null ? 0 : min - 1;
  stmtInsert.run(record);
  return record;
}

function updateProject(id, data) {
  const existing = getProjectById(id);
  if (!existing) return null;

  const updated = { ...existing, ...data, id };

  stmtUpdate.run({
    id: updated.id,
    name: updated.name,
    text: updated.text,
    filename: updated.filename,
    image: updated.image,
    description: updated.description,
    sticky: updated.sticky ? 1 : 0,
    category_id: updated.category_id || null,
    note: updated.note || "",
    site_url: updated.site_url || "",
    live_demo: updated.live_demo || "",
    noindex: updated.noindex ? 1 : 0,
  });
  return getProjectById(id);
}

const deleteProject = db.transaction((id) => {
  const result = stmtDelete.run(id);
  if (result.changes > 0) tagService.deleteOrphanTags();
  return result.changes > 0;
});

const reorderProjects = db.transaction((orderedIds, startIndex = 0) => {
  const all = stmtGetAll.all().map((p) => p.id);
  if (!Number.isInteger(startIndex) || startIndex < 0) return false;
  if (startIndex + orderedIds.length > all.length) return false;
  const current = all.slice(startIndex, startIndex + orderedIds.length);
  const sorted = (ids) => [...ids].sort().join("\u0000");
  if (new Set(orderedIds).size !== orderedIds.length) return false;
  if (sorted(current) !== sorted(orderedIds)) return false;
  all.splice(startIndex, orderedIds.length, ...orderedIds);
  all.forEach((id, index) => stmtSetSortOrder.run(index, id));
  return true;
});

function isFilenameInUse(filename) {
  if (!filename) return false;
  return stmtCountByFilename.get(filename).n > 0;
}

module.exports = {
  isFilenameInUse,
  getAllProjects,
  getAllProjectsPage,
  countAllProjects,
  getListedProjects,
  getListedProjectsPage,
  countListedProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  reorderProjects,
};
