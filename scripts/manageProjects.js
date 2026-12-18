#!/usr/bin/env node

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const db = require("../db/database");
const projectService = require("../services/project.service");
const categoryService = require("../services/category.service");
const tagService = require("../services/tag.service");
const projectImageService = require("../services/projectImage.service");
const thumbnails = require("../lib/thumbnails");
const config = require("../config/config");
const {
  deletePublicUpload,
  deleteGalleryDir,
  downloadExists,
  deleteDownload,
} = require("../lib/files");
const { slugify } = require("../lib/slug");
const { isHttpUrl } = require("../lib/url");
const { isAllowedImageName, freeName } = require("../middleware/upload");

const UPLOADS_DIR = path.join(__dirname, "../public/uploads");
const DOWNLOADS_DIR = path.join(__dirname, "../private_downloads");
const GALLERIES_DIR = path.join(__dirname, "../public/galleries");

function copyImageFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const destName = `project-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const destPath = path.join(UPLOADS_DIR, destName);
  fs.copyFileSync(filePath, destPath);
  return `/uploads/${destName}`;
}

function copyProjectFile(filePath) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
  const destName = freeName(DOWNLOADS_DIR, path.basename(filePath));
  const destPath = path.join(DOWNLOADS_DIR, destName);
  fs.copyFileSync(filePath, destPath);
  return destName;
}

function copyGalleryFile(filePath, projectId) {
  const dir = path.join(GALLERIES_DIR, projectId);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(filePath).toLowerCase();
  const destName = `gallery-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  fs.copyFileSync(filePath, path.join(dir, destName));
  return `/galleries/${projectId}/${destName}`;
}

function checkImagePath(filePath, label) {
  if (!fs.existsSync(filePath))
    throw new Error(`${label} file not found: "${filePath}"`);
  if (!isAllowedImageName(filePath)) {
    throw new Error(
      `${label} must be a PNG, JPEG, GIF, WebP or AVIF file: "${filePath}"`,
    );
  }
}

function checkGalleryList(rawList) {
  const localPaths = String(rawList || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  localPaths.forEach((p) => checkImagePath(p, "Gallery image"));
  return localPaths;
}

function checkProjectFile(value) {
  if (!value) return { copyFrom: null, name: "" };
  if (value.includes("/") || value.includes("\\")) {
    if (!fs.existsSync(value))
      throw new Error(`Project file not found: "${value}"`);
    return { copyFrom: value, name: "" };
  }
  if (!downloadExists(value)) {
    throw new Error(
      `❌ Error: "${value}" is not in private_downloads/. Pass a full path to copy it there.`,
    );
  }
  return { copyFrom: null, name: value };
}

function createPrompter() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return {
    question: (query) => new Promise((resolve) => rl.question(query, resolve)),

    confirm: async (query) => {
      const answer = await new Promise((resolve) =>
        rl.question(`${query} (y/N) `, resolve),
      );
      return ["y", "yes"].includes(answer.toLowerCase().trim());
    },

    close: () => rl.close(),
  };
}

function toBool(value) {
  if (value === true) return true;
  return ["1", "true", "yes", "y"].includes(String(value).toLowerCase().trim());
}

async function handleAddProject(argv) {
  let newProjectData;

  if (argv.name) {
    console.log("Adding project from command-line arguments...");
    newProjectData = { ...argv };
  } else {
    console.log(
      "Welcome to the interactive project creator! Please provide the following details:",
    );
    const prompter = createPrompter();
    try {
      newProjectData = {};

      do {
        newProjectData.name = await prompter.question("Project Name: ");
        if (!newProjectData.name) console.log("Project name cannot be empty.");
      } while (!newProjectData.name);

      newProjectData.id = await prompter.question(
        "Project ID (optional, press Enter to auto-generate): ",
      );
      newProjectData.text = await prompter.question(
        "Short description/tagline: ",
      );
      newProjectData.filename = await prompter.question(
        "Project file (filename if already in private_downloads/, or full path to copy): ",
      );
      newProjectData.image = await prompter.question(
        "Image (URL or full path to a local image file): ",
      );
      newProjectData.description = await prompter.question(
        "Longer description (for project page): ",
      );

      newProjectData.sticky = await prompter.confirm(
        "Pin this project to the top of the grid (sticky)?",
      );

      newProjectData.private = await prompter.confirm(
        "Make this project private (unlisted, reachable only by its direct link)?",
      );

      const categories = categoryService.getAllCategories();
      if (categories.length) {
        console.log("Available categories:");
        categories.forEach((c) => console.log(`  ${c.id}  (${c.name})`));
        newProjectData.category = await prompter.question(
          "Category ID (optional, press Enter for none): ",
        );
      } else {
        console.log(
          "No categories exist yet (create them in the admin panel). Leaving uncategorized.",
        );
        newProjectData.category = "";
      }

      newProjectData.note = await prompter.question(
        "Project note (optional, shown as a styled block on the page): ",
      );

      newProjectData.tags = await prompter.question(
        "Tags (comma-separated, optional): ",
      );
      newProjectData.site_url = await prompter.question(
        "Website URL (optional): ",
      );
      newProjectData.live_demo = await prompter.question(
        "Live demo URL (optional): ",
      );
      newProjectData.gallery = await prompter.question(
        "Screenshot image paths (comma-separated local files, optional): ",
      );
    } finally {
      prompter.close();
    }
  }

  const givenId = (newProjectData.id || "").toString().trim();
  if (givenId) {
    if (givenId !== slugify(givenId)) {
      throw new Error(
        `❌ Error: The project ID "${givenId}" may only use a-z, 0-9 and single hyphens.`,
      );
    }
    newProjectData.id = givenId;
  } else {
    newProjectData.id = slugify(newProjectData.name) || `project-${Date.now()}`;
    console.log(`Auto-generated Project ID: ${newProjectData.id}`);
  }

  const existing = projectService.getProjectById(newProjectData.id);
  if (existing) {
    throw new Error(
      `❌ Error: A project with the ID "${newProjectData.id}" already exists. Please choose a unique ID.`,
    );
  }

  const sticky = toBool(newProjectData.sticky) ? 1 : 0;

  const noindex = toBool(newProjectData.private || newProjectData.noindex)
    ? 1
    : 0;

  const categoryId = (newProjectData.category || "").toString().trim() || null;
  if (categoryId && !categoryService.getCategoryById(categoryId)) {
    throw new Error(
      `❌ Error: Category "${categoryId}" not found. Leave it blank, or create the category in the admin panel first.`,
    );
  }

  const note = (newProjectData.note || "").toString();

  const siteUrl = (newProjectData.site_url || newProjectData["site-url"] || "")
    .toString()
    .trim();
  const liveDemo = (
    newProjectData.live_demo ||
    newProjectData["live-demo"] ||
    ""
  )
    .toString()
    .trim();
  for (const [label, value] of [
    ["Website URL", siteUrl],
    ["Live demo URL", liveDemo],
  ]) {
    if (value && !isHttpUrl(value)) {
      throw new Error(
        `❌ Error: ${label} must start with http:// or https://: "${value}"`,
      );
    }
  }

  const tagsInput = (
    newProjectData.tags ||
    newProjectData.tag ||
    ""
  ).toString();

  const imageInput = (newProjectData.image || "").toString().trim();
  const imageIsUrl = isHttpUrl(imageInput);
  if (imageInput && !imageIsUrl) checkImagePath(imageInput, "Image");
  const download = checkProjectFile(
    (newProjectData.filename || "").toString().trim(),
  );
  const galleryPaths = checkGalleryList(newProjectData.gallery);

  const copied = { image: "", download: "", gallery: [], thumbs: [] };
  try {
    const image =
      imageInput && !imageIsUrl ? copyImageFile(imageInput) : imageInput;
    if (image && !imageIsUrl) {
      copied.image = image;
      console.log(`  Copied image → ${image}`);
    }
    let filename = download.name;
    if (download.copyFrom) {
      filename = copyProjectFile(download.copyFrom);
      copied.download = filename;
      console.log(`  Copied project file → private_downloads/${filename}`);
    }
    for (const p of galleryPaths) {
      const web = copyGalleryFile(p, newProjectData.id);
      copied.gallery.push(web);
      console.log(`  Copied screenshot → ${web}`);
    }
    copied.thumbs =
      copied.gallery.length &&
      config.site.galleryThumbnailsEnabled &&
      thumbnails.isSharpAvailable()
        ? await thumbnails.generateThumbs(copied.gallery)
        : [];

    const newProject = {
      id: newProjectData.id,
      name: newProjectData.name,
      text: newProjectData.text || "",
      filename,
      image,
      description: newProjectData.description || "",
      sticky,
      noindex,
      category_id: categoryId,
      note,
      site_url: siteUrl,
      live_demo: liveDemo,
    };

    db.transaction(() => {
      projectService.createProject(newProject);
      if (tagsInput.trim()) tagService.setProjectTags(newProject.id, tagsInput);
      if (copied.gallery.length) {
        projectImageService.addImages(
          newProject.id,
          copied.gallery,
          copied.thumbs,
        );
      }
    })();

    if (tagsInput.trim()) console.log(`  Tags set: ${tagsInput.trim()}`);
    if (copied.gallery.length)
      console.log(`  Screenshots added: ${copied.gallery.length}`);
    console.log("\n✅ Success! Project has been added to the database:");
    console.log(JSON.stringify(newProject, null, 2));
  } catch (error) {
    deletePublicUpload(copied.image);
    if (copied.download) deleteDownload(copied.download);
    if (copied.gallery.length) deleteGalleryDir(newProjectData.id);
    throw error;
  }
}

async function handleDeleteProject(projectIdToDelete, deleteFile = false) {
  const projectToDelete = projectService.getProjectById(projectIdToDelete);

  if (!projectToDelete) {
    throw new Error(
      `❌ Error: Project with ID "${projectIdToDelete}" not found.`,
    );
  }

  console.log("\nFound project to delete:");
  console.log(JSON.stringify(projectToDelete, null, 2));

  const prompter = createPrompter();
  try {
    const confirmed = await prompter.confirm(
      `Are you sure you want to permanently delete "${projectToDelete.name}" (ID: ${projectIdToDelete})?`,
    );

    if (confirmed) {
      const images = projectImageService.getImagesForProject(projectIdToDelete);
      projectService.deleteProject(projectIdToDelete);

      for (const img of images) {
        deletePublicUpload(img.path);
        if (img.thumb_path) deletePublicUpload(img.thumb_path);
      }
      deleteGalleryDir(projectIdToDelete);
      deletePublicUpload(projectToDelete.image);

      if (deleteFile && projectToDelete.filename) {
        const name = path.basename(projectToDelete.filename);
        const filePath = path.join(DOWNLOADS_DIR, name);
        if (projectService.isFilenameInUse(projectToDelete.filename)) {
          console.log(
            `  Kept downloadable file: private_downloads/${name} (another project uses it)`,
          );
        } else if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
          console.log(`  Deleted downloadable file: private_downloads/${name}`);
        } else {
          console.log(
            `  Downloadable file not found on disk (nothing to delete): ${projectToDelete.filename}`,
          );
        }
      } else if (projectToDelete.filename) {
        console.log(
          `  Kept downloadable file: private_downloads/${projectToDelete.filename} (use --delete-file to remove it)`,
        );
      }

      console.log(
        `\n✅ Success! Project "${projectIdToDelete}" has been deleted.`,
      );
    } else {
      console.log("\nDeletion cancelled by user.");
    }
  } finally {
    prompter.close();
  }
}

function parseArgs() {
  const args = process.argv.slice(2);
  const argv = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const body = arg.substring(2);
      const eq = body.indexOf("=");
      const key = eq === -1 ? body : body.slice(0, eq);
      const value = eq === -1 ? undefined : body.slice(eq + 1);
      if (value !== undefined) {
        argv[key] = value;
      } else if (i + 1 < args.length && !args[i + 1].startsWith("--")) {
        argv[key] = args[i + 1];
        i++;
      } else {
        argv[key] = true;
      }
    } else if (arg === "-h") {
      argv.help = true;
    }
  }

  return argv;
}

function showHelp() {
  console.log(`
  Project Catalog Management Script

  Reads from and writes to the SQLite database at data/portfolio.db (or DB_PATH).
  Changes take effect immediately, with no server restart required.

  Usage:
    node manageProjects.js [options]

  Options:
    --name="<name>"       Project display name.
    --id="<id>"           (Optional) Unique project slug ID. Auto-generated if omitted.
    --text="..."          Short project description or tagline.
    --filename="..."      Downloadable file. Pass a bare filename (e.g., project-v1.zip) if
                          the file is already in private_downloads/, or a full path to a local
                          file and it will be copied into private_downloads/ automatically.
    --image="..."         Project thumbnail. Pass a URL (https://...) or a full path to a
                          local image file and it will be copied into public/uploads/
                          automatically.
    --description="..."   Longer project description.
    --sticky              Pin the project to the top of the grid.
    --private             Hide the project from the grid, category and tag pages,
                          and the sitemap, and ask search engines not to list it. It stays
                          reachable only by its direct URL (a private project link).
    --category="<id>"     Assign the project to an existing category by its ID.
                          Must match a category created in the admin panel.
    --note="..."          Optional styled note shown on the project page.
    --tags="a, b, c"      Comma-separated tags. New tags are created automatically.
    --site-url="..."      Optional website link shown as a button on the project page.
    --live-demo="..."     Optional live-demo link shown as a button on the project page.
    --gallery="a.png,b.png" Comma-separated local screenshot paths. Each is copied into
                          public/galleries/<id>/. Thumbnails are generated when the
                          gallery-thumbnail setting and the sharp package are both enabled.

    --delete <id>         Permanently deletes the project with the specified ID. Also removes
                          its thumbnail image and gallery screenshots (with thumbnails) from
                          disk. The downloadable file is kept unless --delete-file is passed.
    --delete-file         Used with --delete: also delete the project's downloadable file
                          from private_downloads/. Off by default so the file is kept.

    -h, --help            Show this help message.

  Examples:
    # Add a project using interactive prompts:
    node manageProjects.js

    # Add a project using command-line arguments:
    node manageProjects.js --name="New Gadget"

    # Add a sticky project in a category:
    node manageProjects.js --name="New Gadget" --sticky --category="tools"

    # Add a private project (unlisted, shareable only by its direct link):
    node manageProjects.js --name="Secret Deal" --private

    # Add a project with tags, links and screenshots:
    node manageProjects.js --name="New Gadget" \\
      --tags="web, tailwind" --site-url="https://example.com" \\
      --live-demo="https://demo.example.com" --gallery="./a.png,./b.png"

    # Delete a project (keeps the downloadable file):
    node manageProjects.js --delete new-gadget

    # Delete a project and its downloadable file:
    node manageProjects.js --delete new-gadget --delete-file
  `);
}

async function main() {
  const argv = parseArgs();

  if (argv.help) {
    showHelp();
    return;
  }

  if (argv.delete) {
    if (typeof argv.delete !== "string" || argv.delete.trim() === "") {
      throw new Error("Error: --delete flag requires a valid project ID.");
    }
    await handleDeleteProject(argv.delete, toBool(argv["delete-file"]));
  } else {
    await handleAddProject(argv);
  }
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
