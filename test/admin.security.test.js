const { setupEnv } = require("./helpers/env");
setupEnv({ IMAGE_UPLOAD_MAX_BYTES: "4096" });

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  ROOT,
  startApp,
  snapshotFiles,
  newFilesSince,
  removeNewFiles,
  settle,
  pngBytes,
} = require("./helpers/app");

let app;
let cookie;
let snapshot;

const projectService = require(path.join(ROOT, "services/project.service"));
const categoryService = require(path.join(ROOT, "services/category.service"));
const projectImageService = require(
  path.join(ROOT, "services/projectImage.service"),
);
const settingsService = require(path.join(ROOT, "services/settings.service"));
const config = require(path.join(ROOT, "config/config"));

const UPLOADS = path.join(ROOT, "public", "uploads");

function settingsBody(extra = {}) {
  return {
    items_per_page: "6",
    admin_items_per_page: "15",
    email_transport: "smtp",
    email_port: "587",
    ...extra,
  };
}

function fileForm(field, filename, type, content, fields = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append(field, new Blob([content], { type }), filename);
  return form;
}

function seedProject(id, extra = {}) {
  return projectService.createProject({
    id,
    name: id,
    text: "",
    filename: "",
    image: "",
    description: "",
    ...extra,
  });
}

test.before(async () => {
  snapshot = snapshotFiles();
  app = await startApp();
  cookie = await app.login();
});

test.after(async () => {
  await app.close();
  await settle();
  removeNewFiles(snapshot);
});

test("rejects an admin write sent from another site's Origin", async () => {
  const before = categoryService.getAllCategories().length;
  const res = await app.request("POST", "/admin/api/categories", {
    json: { name: "Cross-site" },
    cookie,
    headers: { origin: "https://evil.example" },
  });
  assert.equal(res.status, 403);
  assert.equal(categoryService.getAllCategories().length, before);
});

test("rejects an admin write that carries neither Origin nor Referer", async () => {
  const res = await app.request("POST", "/admin/api/categories", {
    json: { name: "No origin" },
    cookie,
    origin: null,
  });
  assert.equal(res.status, 403);
});

test("accepts an admin write from the site's own Referer", async () => {
  const res = await app.request("POST", "/admin/api/categories", {
    json: { name: "Same site" },
    cookie,
    origin: null,
    headers: { referer: `${app.base}/admin/categories` },
  });
  assert.equal(res.status, 201);
});

test("a POST with ?_method=DELETE does not delete a project", async () => {
  seedProject("override-target");
  await app.request(
    "POST",
    "/admin/api/projects/override-target?_method=DELETE",
    {
      cookie,
      form: { x: "1" },
    },
  );
  assert.ok(projectService.getProjectById("override-target"));
});

test("refuses a sendmail path outside the allowlist", async () => {
  const res = await app.request("POST", "/admin/api/settings", {
    cookie,
    json: settingsBody({
      email_transport: "sendmail",
      email_sendmail_path: "/bin/sh",
    }),
  });
  assert.equal(res.status, 400);
  assert.notEqual(config.email.sendmailPath, "/bin/sh");
});

test("ignores a stored sendmail path outside the allowlist", () => {
  settingsService.setMany({ email_sendmail_path: "/tmp/evil" });
  try {
    assert.equal(config.email.sendmailPath, "/usr/sbin/sendmail");
  } finally {
    settingsService.setMany({ email_sendmail_path: "/usr/sbin/sendmail" });
  }
});

test("rejects a base URL that is not http or https", async () => {
  const res = await app.request("POST", "/admin/api/settings", {
    cookie,
    json: settingsBody({ seo_base_url: "javascript:alert(1)" }),
  });
  assert.equal(res.status, 400);
  assert.equal(config.seo.baseUrl, "");
});

test("clears the stored SMTP password when asked", async () => {
  settingsService.setMany({ email_pass: "old-secret" });
  const res = await app.request("POST", "/admin/api/settings", {
    cookie,
    json: settingsBody({ email_pass_clear: "1" }),
  });
  assert.equal(res.status, 200);
  assert.equal(config.email.pass, "");
});

test("rejects a non-image file name sent with an image MIME type", async () => {
  const res = await app.request("POST", "/admin/api/settings/og-image", {
    cookie,
    multipart: fileForm(
      "image",
      "x.html",
      "image/png",
      "<script>alert(1)</script>",
    ),
  });
  assert.equal(res.status, 400);
  await settle();
  const html = newFilesSince(snapshot, UPLOADS).filter((f) =>
    f.endsWith(".html"),
  );
  assert.deepEqual(html, []);
});

test("answers an upload error with JSON instead of an HTML error page", async () => {
  const res = await app.request("POST", "/admin/api/settings/og-image", {
    cookie,
    multipart: fileForm("unexpected", "a.png", "image/png", pngBytes()),
  });
  assert.equal(res.status, 400);
  assert.match(res.headers["content-type"], /application\/json/);
  assert.equal(res.json().success, false);
});

test("rejects an image larger than the image size limit", async () => {
  const before = newFilesSince(snapshot, UPLOADS).length;
  const res = await app.request("POST", "/admin/api/settings/og-image", {
    cookie,
    multipart: fileForm("image", "big.png", "image/png", pngBytes(8192)),
  });
  assert.equal(res.status, 400);
  await settle();
  assert.equal(newFilesSince(snapshot, UPLOADS).length, before);
});

test("keeps the old OG image when saving the new one fails", async () => {
  const first = await app.request("POST", "/admin/api/settings/og-image", {
    cookie,
    multipart: fileForm("image", "one.png", "image/png", pngBytes()),
  });
  assert.equal(first.status, 200);
  const oldFile = path.join(ROOT, "public", first.json().image);

  const original = settingsService.setMany;
  settingsService.setMany = () => {
    throw new Error("disk full");
  };
  try {
    const second = await app.request("POST", "/admin/api/settings/og-image", {
      cookie,
      multipart: fileForm("image", "two.png", "image/png", pngBytes()),
    });
    assert.equal(second.status, 500);
  } finally {
    settingsService.setMany = original;
  }
  await settle();
  assert.ok(
    fs.existsSync(oldFile),
    "the stored OG image must survive a failed save",
  );
});

test("an edit cannot point the card image at another file", async () => {
  const keep = path.join(UPLOADS, `keep-${Date.now()}.png`);
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(keep, pngBytes());
  const stored = `/uploads/${path.basename(keep)}`;
  seedProject("image-owner", { image: stored });

  const form = new FormData();
  form.append("name", "image-owner");
  form.append("existing_image", "/uploads/someone-elses.png");
  const res = await app.request("PUT", "/admin/api/projects/image-owner", {
    cookie,
    multipart: form,
  });
  assert.equal(res.status, 200);
  assert.equal(projectService.getProjectById("image-owner").image, stored);
});

test("delete_images only removes images of the project being edited", async () => {
  seedProject("edited");
  seedProject("bystander");
  const [img] = projectImageService.addImages("bystander", [
    "/galleries/bystander/a.png",
  ]);

  const form = new FormData();
  form.append("name", "edited");
  form.append("delete_images", img.id);
  await app.request("PUT", "/admin/api/projects/edited", {
    cookie,
    multipart: form,
  });

  assert.equal(projectImageService.getImagesForProject("bystander").length, 1);
});

test("rejects a project link that is not http or https", async () => {
  const form = new FormData();
  form.append("name", "Bad link");
  form.append("site_url", "javascript:alert(1)");
  const res = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: form,
  });
  assert.equal(res.status, 400);
});

test("rejects a download file name that does not exist in private_downloads", async () => {
  const form = new FormData();
  form.append("name", "Missing file");
  form.append("filename", "no-such-file-anywhere.zip");
  const res = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: form,
  });
  assert.equal(res.status, 400);
});
