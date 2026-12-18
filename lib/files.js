const fs = require("fs");
const path = require("path");

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const GALLERIES_DIR = path.join(PUBLIC_DIR, "galleries");
const DELETABLE_ROOTS = [path.join(PUBLIC_DIR, "uploads"), GALLERIES_DIR];
const DOWNLOAD_DIR = path.join(__dirname, "..", "private_downloads");

function downloadPath(name) {
  if (typeof name !== "string" || !name || name !== path.basename(name))
    return null;
  if (name === "." || name === "..") return null;
  return path.join(DOWNLOAD_DIR, name);
}

function downloadExists(name) {
  const file = downloadPath(name);
  return Boolean(file && fs.existsSync(file));
}

function deleteDownload(name) {
  const file = downloadPath(name);
  if (!file) return;
  fs.rm(file, { force: true }, (err) => {
    if (err) console.error("Failed to delete download:", err);
  });
}

function deletePublicUpload(webPath) {
  if (!webPath || typeof webPath !== "string" || !webPath.startsWith("/"))
    return;
  const filePath = path.resolve(PUBLIC_DIR, `.${webPath}`);
  const inside = DELETABLE_ROOTS.some((root) =>
    filePath.startsWith(root + path.sep),
  );
  if (!inside) return;
  fs.unlink(filePath, (err) => {
    if (err) console.error("Failed to delete upload:", err);
  });
}

function galleryDirFor(projectId) {
  const safeId = path.basename(String(projectId));
  if (!safeId || safeId === "." || safeId === "..") {
    throw new Error(`Unsafe project id for gallery path: ${projectId}`);
  }
  return path.join(GALLERIES_DIR, safeId);
}

function moveGalleryFiles(projectId, files) {
  const dir = galleryDirFor(projectId);
  fs.mkdirSync(dir, { recursive: true });
  const safeId = path.basename(String(projectId));
  return files.map((file) => {
    const dest = path.join(dir, file.filename);
    try {
      fs.renameSync(file.path, dest);
    } catch (err) {
      if (err.code !== "EXDEV") throw err;
      fs.copyFileSync(file.path, dest);
      fs.unlinkSync(file.path);
    }
    return `/galleries/${safeId}/${file.filename}`;
  });
}

function deleteGalleryDir(projectId) {
  let dir;
  try {
    dir = galleryDirFor(projectId);
  } catch (err) {
    console.error(err.message);
    return;
  }
  fs.rm(dir, { recursive: true, force: true }, (err) => {
    if (err) console.error("Failed to delete gallery directory:", err);
  });
}

module.exports = {
  deletePublicUpload,
  moveGalleryFiles,
  deleteGalleryDir,
  DOWNLOAD_DIR,
  downloadExists,
  deleteDownload,
};
