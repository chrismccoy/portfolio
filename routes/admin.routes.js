const express = require("express");
const requireAuth = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimiter");
const account = require("../controllers/admin/account.controller");
const projects = require("../controllers/admin/projects.controller");
const categories = require("../controllers/admin/categories.controller");
const settings = require("../controllers/admin/settings.controller");
const requireSameOrigin = require("../middleware/sameOrigin");
const { uploadFields: buildUploadFields } = require("../middleware/upload");

const router = express.Router();

router.use(requireSameOrigin);

router.get("/login", account.renderLoginPage);

router.post("/login", authLimiter, account.handleLogin);

router.post("/logout", account.handleLogout);
router.get("/dashboard", requireAuth, projects.renderDashboard);
router.get("/dashboard/page/:page", requireAuth, projects.renderDashboard);
router.get("/projects/add", requireAuth, projects.renderAddProjectPage);
router.get("/projects/:id/edit", requireAuth, projects.renderEditProjectPage);

router.get("/categories", requireAuth, categories.renderCategoriesPage);
router.post("/api/categories", requireAuth, categories.createCategory);
router.put("/api/categories/:id", requireAuth, categories.updateCategory);
router.delete("/api/categories/:id", requireAuth, categories.deleteCategory);

router.get("/settings", requireAuth, settings.renderSettingsPage);
router.post("/api/settings", requireAuth, settings.updateSettings);

router.post(
  "/api/settings/default-thumbnail",
  requireAuth,
  buildUploadFields([{ name: "image", maxCount: 1 }]),
  settings.updateDefaultThumbnail,
);

router.post(
  "/api/settings/default-thumbnail/remove",
  requireAuth,
  settings.removeDefaultThumbnail,
);

router.post(
  "/api/settings/og-image",
  requireAuth,
  buildUploadFields([{ name: "image", maxCount: 1 }]),
  settings.updateOgImage,
);

router.post(
  "/api/settings/og-image/remove",
  requireAuth,
  settings.removeOgImage,
);

router.post("/api/account", requireAuth, account.updateAdminCredentials);

router.get("/api/projects/:id", requireAuth, projects.getProjectById);

const uploadFields = buildUploadFields([
  { name: "image", maxCount: 1 },
  { name: "projectfile", maxCount: 1 },
  { name: "gallery", maxCount: 10 },
]);

router.post("/api/projects", requireAuth, uploadFields, projects.createProject);
router.post("/api/projects/reorder", requireAuth, projects.reorderProjects);
router.put(
  "/api/projects/:id",
  requireAuth,
  uploadFields,
  projects.updateProject,
);
router.delete("/api/projects/:id", requireAuth, projects.deleteProject);

module.exports = router;
