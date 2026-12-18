const db = require("../db/database");

const stmtGetForProject = db.prepare(
  "SELECT * FROM project_images WHERE project_id = ? ORDER BY sort_order ASC, rowid ASC",
);
const stmtMaxSort = db.prepare(
  "SELECT MAX(sort_order) AS max FROM project_images WHERE project_id = ?",
);
const stmtInsert = db.prepare(`
  INSERT INTO project_images (id, project_id, path, thumb_path, sort_order, created_at)
  VALUES (@id, @project_id, @path, @thumb_path, @sort_order, @created_at)
`);
const stmtGetById = db.prepare(
  "SELECT * FROM project_images WHERE id = ? AND project_id = ?",
);
const stmtDelete = db.prepare(
  "DELETE FROM project_images WHERE id = ? AND project_id = ?",
);

function getImagesForProject(projectId) {
  return stmtGetForProject.all(projectId);
}

const addImages = db.transaction((projectId, paths, thumbPaths = []) => {
  const { max } = stmtMaxSort.get(projectId);
  let next = max === null ? 0 : max + 1;
  const now = new Date().toISOString();
  const rows = [];
  paths.forEach((path, i) => {
    const row = {
      id: `img-${Date.now()}-${next}-${Math.round(Math.random() * 1e9)}`,
      project_id: projectId,
      path,
      thumb_path: thumbPaths[i] || "",
      sort_order: next,
      created_at: now,
    };
    stmtInsert.run(row);
    rows.push(row);
    next += 1;
  });
  return rows;
});

function deleteImage(id, projectId) {
  const row = stmtGetById.get(id, projectId);
  if (!row) return null;
  stmtDelete.run(id, projectId);
  return { path: row.path, thumb_path: row.thumb_path || "" };
}

module.exports = { getImagesForProject, addImages, deleteImage };
