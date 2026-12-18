const db = require("../../db/database");
const projectService = require("../../services/project.service");
const categoryService = require("../../services/category.service");
const tagService = require("../../services/tag.service");
const projectImageService = require("../../services/projectImage.service");
const config = require("../../config/config");
const { paginate } = require("../../lib/paginate");
const { slugify } = require("../../lib/slug");
const {
  deletePublicUpload,
  moveGalleryFiles,
  deleteGalleryDir,
  downloadExists,
  deleteDownload,
} = require("../../lib/files");
const { isHttpUrl } = require("../../lib/url");
const { removeUploadedFiles } = require("../../middleware/upload");
const thumbnails = require("../../lib/thumbnails");

function thumbnailsActive() {
  return config.site.galleryThumbnailsEnabled && thumbnails.isSharpAvailable();
}

function toIdArray(value) {
  return []
    .concat(value || [])
    .filter((v) => typeof v === "string" && v.trim());
}

function renderDashboard(req, res) {
  try {
    const categories = categoryService.getAllCategories();

    let activeCategory = String(req.query.category || "").trim();
    const validFilter =
      activeCategory === "uncategorized" ||
      categories.some((c) => c.id === activeCategory);
    if (!validFilter) activeCategory = "";

    const q = String(req.query.q || "").trim();

    const reorderEnabled = !activeCategory && !q;

    const params = new URLSearchParams();
    if (activeCategory) params.set("category", activeCategory);
    if (q) params.set("q", q);
    const queryString = params.toString() ? `?${params.toString()}` : "";

    const category = activeCategory || undefined;
    const totalProjects = projectService.countAllProjects(category, q);
    const itemsPerPage = config.adminItemsPerPage;

    const page = paginate({
      total: totalProjects,
      perPage: itemsPerPage,
      page: req.params.page,
    });

    if (page.outOfRange) {
      const target =
        page.totalPages <= 1
          ? `/admin/dashboard${queryString}`
          : `/admin/dashboard/page/${page.totalPages}${queryString}`;
      return res.redirect(target);
    }

    const startIndex = page.startIndex;
    const projects = projectService.getAllProjectsPage(
      category,
      q,
      itemsPerPage,
      startIndex,
    );

    const email = config.email;
    const emailReady =
      Boolean(email.from) &&
      (email.useSendmail ? Boolean(email.sendmailPath) : Boolean(email.host));

    res.render("admin/dashboard", {
      projects,
      totalProjects,
      emailReady,
      startIndex,
      categories,
      activeCategory,
      q,
      reorderEnabled,
      queryString,
      pagination: {
        currentPage: page.currentPage,
        totalPages: page.totalPages,
        hasPreviousPage: page.hasPreviousPage,
        hasNextPage: page.hasNextPage,
      },
    });
  } catch (error) {
    res.status(500).send("Error reading project data.");
  }
}

function renderAddProjectPage(req, res) {
  res.render("admin/add-project", {
    categories: categoryService.getAllCategories(),
    tagsValue: "",
    galleryImages: [],
  });
}

function renderEditProjectPage(req, res) {
  try {
    const project = projectService.getProjectById(req.params.id);
    if (!project) return res.redirect("/admin/dashboard");
    res.render("admin/edit-project", {
      project,
      categories: categoryService.getAllCategories(),
      tagsValue: tagService
        .getTagsForProject(project.id)
        .map((t) => t.name)
        .join(", "),
      galleryImages: projectImageService.getImagesForProject(project.id),
    });
  } catch (error) {
    res.redirect("/admin/dashboard");
  }
}

function getProjectById(req, res) {
  try {
    const project = projectService.getProjectById(req.params.id);
    if (project) {
      res.json({ success: true, project });
    } else {
      res.status(404).json({ success: false, message: "Project not found" });
    }
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error reading project data." });
  }
}

function readProjectFields(body) {
  const str = (v) => (typeof v === "string" ? v : "");
  const name = str(body.name).trim();
  if (!name) return { error: "Project name is required." };

  const siteUrl = str(body.site_url).trim();
  const liveDemo = str(body.live_demo).trim();
  if (siteUrl && !isHttpUrl(siteUrl)) {
    return { error: "The website link must start with http:// or https://." };
  }
  if (liveDemo && !isHttpUrl(liveDemo)) {
    return { error: "The live demo link must start with http:// or https://." };
  }

  const categoryId = str(body.category_id).trim() || null;
  if (categoryId && !categoryService.getCategoryById(categoryId)) {
    return { error: "The selected category no longer exists." };
  }

  return {
    data: {
      name,
      text: str(body.text),
      description: str(body.description),
      note: str(body.note),
      site_url: siteUrl,
      live_demo: liveDemo,
      category_id: categoryId,
      sticky: body.sticky ? 1 : 0,
      noindex: body.noindex ? 1 : 0,
    },
  };
}

function removeMovedGallery(paths, thumbs) {
  for (const webPath of [...paths, ...thumbs]) {
    if (webPath) deletePublicUpload(webPath);
  }
}

function deleteDownloadIfUnused(filename) {
  if (filename && !projectService.isFilenameInUse(filename))
    deleteDownload(filename);
}

async function createProject(req, res) {
  let moved = [];
  let thumbs = [];
  try {
    const fields = readProjectFields(req.body);
    if (fields.error) {
      removeUploadedFiles(req);
      return res.status(400).json({ success: false, message: fields.error });
    }

    const imageFile = req.files?.image?.[0];
    const projectFile = req.files?.projectfile?.[0];

    let filename = "";
    if (projectFile) {
      filename = projectFile.filename;
    } else if (
      typeof req.body.filename === "string" &&
      req.body.filename.trim()
    ) {
      filename = req.body.filename.trim();
      if (!downloadExists(filename)) {
        removeUploadedFiles(req);
        return res.status(400).json({
          success: false,
          message: "No file with that name exists in private_downloads/.",
        });
      }
    }

    const id = (slugify(fields.data.name) || "project") + "-" + Date.now();
    const record = {
      ...fields.data,
      id,
      filename,
      image: imageFile ? `/uploads/${imageFile.filename}` : "",
    };

    const galleryFiles = req.files?.gallery || [];
    if (galleryFiles.length) {
      moved = moveGalleryFiles(id, galleryFiles);
      thumbs = thumbnailsActive() ? await thumbnails.generateThumbs(moved) : [];
    }

    db.transaction(() => {
      projectService.createProject(record);
      tagService.setProjectTags(id, req.body.tags);
      if (moved.length) projectImageService.addImages(id, moved, thumbs);
    })();

    res
      .status(201)
      .json({ success: true, project: projectService.getProjectById(id) });
  } catch (error) {
    console.error("Error saving project:", error);
    removeUploadedFiles(req);
    removeMovedGallery(moved, thumbs);
    res.status(500).json({ success: false, message: "Error saving project." });
  }
}

async function updateProject(req, res) {
  let moved = [];
  let thumbs = [];
  try {
    const id = req.params.id;
    const existing = projectService.getProjectById(id);
    if (!existing) {
      removeUploadedFiles(req);
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    const fields = readProjectFields(req.body);
    if (fields.error) {
      removeUploadedFiles(req);
      return res.status(400).json({ success: false, message: fields.error });
    }

    const imageFile = req.files?.image?.[0];
    const projectFile = req.files?.projectfile?.[0];
    const image = imageFile ? `/uploads/${imageFile.filename}` : existing.image;
    const filename = projectFile ? projectFile.filename : existing.filename;

    const galleryFiles = req.files?.gallery || [];
    if (galleryFiles.length) {
      moved = moveGalleryFiles(id, galleryFiles);
      thumbs = thumbnailsActive() ? await thumbnails.generateThumbs(moved) : [];
    }

    const removedImages = [];
    let updated;
    db.transaction(() => {
      updated = projectService.updateProject(id, {
        ...fields.data,
        image,
        filename,
      });
      tagService.setProjectTags(id, req.body.tags);
      for (const imageId of toIdArray(req.body.delete_images)) {
        const removed = projectImageService.deleteImage(imageId, id);
        if (removed) removedImages.push(removed);
      }
      if (moved.length) projectImageService.addImages(id, moved, thumbs);
    })();

    if (imageFile && existing.image !== image)
      deletePublicUpload(existing.image);
    if (projectFile && existing.filename !== filename)
      deleteDownloadIfUnused(existing.filename);
    for (const removed of removedImages) {
      deletePublicUpload(removed.path);
      if (removed.thumb_path) deletePublicUpload(removed.thumb_path);
    }

    res.json({ success: true, project: updated });
  } catch (error) {
    console.error("Error updating project:", error);
    removeUploadedFiles(req);
    removeMovedGallery(moved, thumbs);
    res
      .status(500)
      .json({ success: false, message: "Error updating project." });
  }
}

function reorderProjects(req, res) {
  try {
    const { order } = req.body;
    const startIndex =
      req.body.startIndex === undefined ? 0 : Number(req.body.startIndex);

    if (
      !Array.isArray(order) ||
      order.some((id) => typeof id !== "string") ||
      !Number.isInteger(startIndex) ||
      startIndex < 0
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order payload." });
    }

    if (!projectService.reorderProjects(order, startIndex)) {
      return res.status(400).json({
        success: false,
        message: "The project list has changed. Reload the page and try again.",
      });
    }
    res.json({ success: true });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error saving project order." });
  }
}

function deleteProject(req, res) {
  try {
    const id = req.params.id;
    const project = projectService.getProjectById(id);
    const images = project ? projectImageService.getImagesForProject(id) : [];
    if (!project || !projectService.deleteProject(id)) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    for (const img of images) {
      deletePublicUpload(img.path);
      if (img.thumb_path) deletePublicUpload(img.thumb_path);
    }
    deleteGalleryDir(id);
    deletePublicUpload(project.image);
    deleteDownloadIfUnused(project.filename);

    res.json({ success: true, message: "Project deleted" });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error deleting project." });
  }
}

module.exports = {
  renderDashboard,
  renderAddProjectPage,
  renderEditProjectPage,
  getProjectById,
  createProject,
  updateProject,
  reorderProjects,
  deleteProject,
};
