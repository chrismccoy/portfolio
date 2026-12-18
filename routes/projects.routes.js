const express = require("express");
const pageController = require("../controllers/projects/page.controller");
const downloadController = require("../controllers/projects/download.controller");

const router = express.Router();

router.get("/page/:page", pageController.renderProjectsPage);
router.get(
  "/category/:categoryId/page/:page",
  pageController.renderProjectsPage,
);
router.get("/category/:categoryId", pageController.renderProjectsPage);
router.get("/browse/:categoryId/page/:page", pageController.renderProjectsPage);
router.get("/browse/:categoryId", pageController.renderProjectsPage);
router.get("/tag/:tagSlug/page/:page", pageController.renderTagPage);
router.get("/tag/:tagSlug", pageController.renderTagPage);
router.get("/", pageController.renderProjectsPage);
router.get("/project/:projectId", pageController.renderProjectPage);

router.get("/download/project/:projectId", downloadController.serveProjectFile);

module.exports = router;
