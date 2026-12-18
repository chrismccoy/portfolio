const path = require("path");
const fs = require("fs");
const projectService = require("../../services/project.service");

const DOWNLOAD_DIR = path.join(__dirname, "..", "..", "private_downloads");

function serveProjectFile(req, res) {
  const projectId = req.params.projectId;

  if (
    !projectId ||
    projectId.includes("..") ||
    projectId.includes("/") ||
    projectId.includes("\\")
  ) {
    return res.status(404).render("404", { siteTitle: res.locals.siteTitle });
  }

  const project = projectService.getProjectById(projectId);
  if (!project || !project.filename) {
    return res.status(404).render("404", { siteTitle: res.locals.siteTitle });
  }

  const safeName = path.basename(project.filename);
  const filePath = path.join(DOWNLOAD_DIR, safeName);
  if (
    !filePath.startsWith(DOWNLOAD_DIR + path.sep) ||
    !fs.existsSync(filePath)
  ) {
    return res.status(404).render("404", { siteTitle: res.locals.siteTitle });
  }

  return res.download(filePath, safeName, (err) => {
    if (err && !res.headersSent) {
      res.status(404).render("404", { siteTitle: res.locals.siteTitle });
    }
  });
}

module.exports = { serveProjectFile };
