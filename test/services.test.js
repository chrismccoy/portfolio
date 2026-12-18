const { setupEnv } = require("./helpers/env");
const { dbPath } = setupEnv();

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Module = require("node:module");
const Database = require("better-sqlite3");
const {
  ROOT,
  settle,
  snapshotFiles,
  removeNewFiles,
} = require("./helpers/app");

const projectService = require(path.join(ROOT, "services/project.service"));
const categoryService = require(path.join(ROOT, "services/category.service"));
const tagService = require(path.join(ROOT, "services/tag.service"));
const settingsService = require(path.join(ROOT, "services/settings.service"));
const { paginate } = require(path.join(ROOT, "lib/paginate"));
const { slugify } = require(path.join(ROOT, "lib/slug"));

const BASE = { text: "", filename: "", image: "", description: "" };

let snapshot;
test.before(() => {
  snapshot = snapshotFiles();
});
test.after(async () => {
  await settle();
  removeNewFiles(snapshot);
});

test("getProjectById includes the category name", () => {
  categoryService.createCategory({
    id: "tools",
    name: "Tools",
    created_at: "",
  });
  projectService.createProject({
    ...BASE,
    id: "with-cat",
    name: "With cat",
    category_id: "tools",
  });
  assert.equal(
    projectService.getProjectById("with-cat").category_name,
    "Tools",
  );
});

test("createProject fills in defaults for missing and undefined fields", () => {
  projectService.createProject({
    id: "minimal",
    name: "Minimal",
    sticky: undefined,
  });
  const row = projectService.getProjectById("minimal");
  assert.equal(row.text, "");
  assert.equal(row.sticky, 0);
});

test("updateProject returns the stored row, not the merged input", () => {
  projectService.createProject({ ...BASE, id: "upd", name: "Upd" });
  const result = projectService.updateProject("upd", {
    name: "Updated",
    stray: "x",
  });
  assert.equal(result.name, "Updated");
  assert.equal("stray" in result, false);
});

test("setProjectTags skips tag names that are not strings", () => {
  projectService.createProject({ ...BASE, id: "odd-tags", name: "Odd tags" });
  tagService.setProjectTags("odd-tags", ["ok", { evil: 1 }, 5]);
  assert.deepEqual(
    tagService.getTagsForProject("odd-tags").map((t) => t.name),
    ["ok"],
  );
});

test("a tag name without Latin letters still becomes a tag", () => {
  projectService.createProject({ ...BASE, id: "kanji", name: "Kanji" });
  tagService.setProjectTags("kanji", "日本");
  assert.equal(tagService.getTagsForProject("kanji").length, 1);
});

test("tags no project uses any more are removed", () => {
  projectService.createProject({ ...BASE, id: "tagged", name: "Tagged" });
  tagService.setProjectTags("tagged", "ephemeral-a, ephemeral-b");
  tagService.setProjectTags("tagged", "ephemeral-b");
  projectService.createProject({ ...BASE, id: "tagged-2", name: "Tagged 2" });
  tagService.setProjectTags("tagged-2", "ephemeral-c");
  projectService.deleteProject("tagged-2");

  const ids = tagService.getAllTags().map((t) => t.id);
  assert.equal(ids.includes("ephemeral-a"), false);
  assert.equal(ids.includes("ephemeral-c"), false);
  assert.equal(ids.includes("ephemeral-b"), true);
});

test("getTagsForProjects handles more IDs than SQLite allows as parameters", () => {
  const ids = Array.from({ length: 40000 }, (_, i) => `p-${i}`);
  assert.deepEqual(tagService.getTagsForProjects(ids), {});
});

test("setMany stores null as an empty string", () => {
  settingsService.setMany({ nullable: null });
  assert.equal(settingsService.getRaw("nullable"), "");
});

test("settings written by another process are seen without a restart", () => {
  settingsService.getString("site_title");
  const other = new Database(dbPath);
  other
    .prepare(
      "INSERT INTO settings (key, value) VALUES ('site_title', 'From the CLI') " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .run();
  other.close();
  assert.equal(settingsService.getString("site_title"), "From the CLI");
});

test("paginate treats a page size below 1 as 1", () => {
  const page = paginate({ total: 3, perPage: 0, page: 1 });
  assert.equal(page.totalPages, 3);
  assert.equal(page.startIndex, 0);
});

test("paginate marks any page past the first as out of range on an empty list", () => {
  assert.equal(paginate({ total: 0, perPage: 6, page: 3 }).outOfRange, true);
  assert.equal(paginate({ total: 0, perPage: 6, page: 1 }).outOfRange, false);
});

test("slugify transliterates accented letters", () => {
  assert.equal(slugify("Café Déjà Vu"), "cafe-deja-vu");
});

test("lib/markdown does not change marked's shared defaults", () => {
  require(path.join(ROOT, "lib/markdown"));
  const { marked } = require("marked");
  assert.equal(marked.defaults.breaks, false);
});

test("renderMarkdown keeps line breaks and drops data: image URIs", () => {
  const { renderMarkdown } = require(path.join(ROOT, "lib/markdown"));
  assert.match(renderMarkdown("a\nb"), /<br/);
  const html = renderMarkdown(
    "![x](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)",
  );
  assert.equal(html.includes("data:"), false);
});

test("deletePublicUpload refuses a path that climbs out of the upload folders", async () => {
  const { deletePublicUpload } = require(path.join(ROOT, "lib/files"));
  const victim = path.join(ROOT, `victim-${Date.now()}.txt`);
  fs.writeFileSync(victim, "keep me");
  try {
    deletePublicUpload(`/uploads/../../${path.basename(victim)}`);
    await settle();
    assert.ok(fs.existsSync(victim));
  } finally {
    fs.rmSync(victim, { force: true });
  }
});

test("moveGalleryFiles copies when a rename crosses file systems", () => {
  const { moveGalleryFiles, deleteGalleryDir } = require(
    path.join(ROOT, "lib/files"),
  );
  const uploads = path.join(ROOT, "public", "uploads");
  fs.mkdirSync(uploads, { recursive: true });
  const src = path.join(uploads, `exdev-${Date.now()}.png`);
  fs.writeFileSync(src, "img");

  const original = fs.renameSync;
  fs.renameSync = () => {
    const err = new Error("cross-device link not permitted");
    err.code = "EXDEV";
    throw err;
  };
  let paths;
  try {
    paths = moveGalleryFiles("exdev-project", [
      { path: src, filename: path.basename(src) },
    ]);
  } finally {
    fs.renameSync = original;
  }
  const dest = path.join(ROOT, "public", paths[0]);
  assert.equal(fs.readFileSync(dest, "utf8"), "img");
  assert.equal(fs.existsSync(src), false);
  deleteGalleryDir("exdev-project");
});

test("a sharp package that fails to load is logged", () => {
  const thumbsPath = require.resolve(path.join(ROOT, "lib/thumbnails"));
  delete require.cache[thumbsPath];
  const originalRequire = Module.prototype.require;
  const originalError = console.error;
  const logged = [];
  Module.prototype.require = function (id) {
    if (id === "sharp")
      throw new Error("Could not load the sharp native module");
    return originalRequire.apply(this, arguments);
  };
  console.error = (...args) => logged.push(args.join(" "));
  try {
    const thumbnails = require(thumbsPath);
    assert.equal(thumbnails.isSharpAvailable(), false);
  } finally {
    Module.prototype.require = originalRequire;
    console.error = originalError;
    delete require.cache[thumbsPath];
  }
  assert.ok(
    logged.some((line) => line.includes("sharp")),
    "the load error must be logged",
  );
});

test("rate-limit numbers are parsed as decimal", () => {
  const configPath = require.resolve(
    path.join(ROOT, "config/rateLimit.config.js"),
  );
  delete require.cache[configPath];
  const saved = process.env.AUTH_RATE_LIMIT_MAX;
  process.env.AUTH_RATE_LIMIT_MAX = "0x10";
  try {
    const { authLimiterConfig } = require(configPath);
    assert.notEqual(authLimiterConfig.max ?? authLimiterConfig.limit, 16);
  } finally {
    process.env.AUTH_RATE_LIMIT_MAX = saved;
    delete require.cache[configPath];
  }
});

test("the port from the environment is a number", () => {
  const configPath = require.resolve(path.join(ROOT, "config/config"));
  delete require.cache[configPath];
  const saved = process.env.PORT;
  process.env.PORT = "3001";
  try {
    assert.equal(require(configPath).port, 3001);
  } finally {
    process.env.PORT = saved;
    delete require.cache[configPath];
  }
});

test("the email transport is reused until the email settings change", () => {
  const nodemailer = require("nodemailer");
  const emailService = require(path.join(ROOT, "services/email.service"));
  settingsService.setMany({
    email_use_sendmail: "0",
    email_host: "smtp.one.invalid",
  });
  const original = nodemailer.createTransport;
  let created = 0;
  nodemailer.createTransport = () => {
    created += 1;
    return { sendMail: async () => ({}) };
  };
  try {
    emailService.getTransporter();
    emailService.getTransporter();
    assert.equal(created, 1);
    settingsService.setMany({ email_host: "smtp.two.invalid" });
    emailService.getTransporter();
    assert.equal(created, 2);
  } finally {
    nodemailer.createTransport = original;
  }
});

test("a sent contact message does not log the visitor's email address", async () => {
  const nodemailer = require("nodemailer");
  const emailService = require(path.join(ROOT, "services/email.service"));
  settingsService.setMany({
    email_use_sendmail: "0",
    email_host: "smtp.log.invalid",
    email_from_email: "site@example.com",
  });
  const original = nodemailer.createTransport;
  const originalLog = console.log;
  const logged = [];
  nodemailer.createTransport = () => ({ sendMail: async () => ({}) });
  console.log = (...args) => logged.push(args.join(" "));
  try {
    const sent = await emailService.sendContactMessage({
      name: "Visitor",
      email: "visitor@example.com",
      message: "Hello",
    });
    assert.equal(sent, true);
  } finally {
    nodemailer.createTransport = original;
    console.log = originalLog;
  }
  assert.equal(
    logged.some((line) => line.includes("visitor@example.com")),
    false,
  );
});

test("checkLogin does not block the event loop", () => {
  const adminAuth = require(path.join(ROOT, "services/adminAuth.service"));
  const result = adminAuth.checkLogin("admin", "wrong");
  assert.ok(result instanceof Promise, "checkLogin must return a promise");
  return result;
});

test("checkLogin compares in constant time even when the lengths differ", async () => {
  const adminAuth = require(path.join(ROOT, "services/adminAuth.service"));
  const original = crypto.timingSafeEqual;
  let calls = 0;
  crypto.timingSafeEqual = (a, b) => {
    calls += 1;
    return original(a, b);
  };
  try {
    assert.equal(await adminAuth.checkLogin("x", "y"), false);
  } finally {
    crypto.timingSafeEqual = original;
  }
  assert.ok(
    calls >= 2,
    "both the username and the password must reach timingSafeEqual",
  );
});

test("the initial admin credentials come from config.admin, not process.env", async () => {
  const adminAuth = require(path.join(ROOT, "services/adminAuth.service"));
  const config = require(path.join(ROOT, "config/config"));
  const saved = { ...config.admin };
  const savedEnv = {
    user: process.env.ADMIN_USERNAME,
    pass: process.env.ADMIN_PASSWORD,
  };
  config.admin.username = "config-user";
  config.admin.password = "config-password";
  process.env.ADMIN_USERNAME = "env-user";
  process.env.ADMIN_PASSWORD = "env-password";
  try {
    assert.equal(adminAuth.getUsername(), "config-user");
    assert.equal(
      await adminAuth.checkLogin("config-user", "config-password"),
      true,
    );
    assert.equal(await adminAuth.checkLogin("env-user", "env-password"), false);
  } finally {
    Object.assign(config.admin, saved);
    process.env.ADMIN_USERNAME = savedEnv.user;
    process.env.ADMIN_PASSWORD = savedEnv.pass;
  }
});
