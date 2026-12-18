const { setupEnv } = require("./helpers/env");
setupEnv();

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

const projectService = require(path.join(ROOT, "services/project.service"));

const UPLOADS = path.join(ROOT, "public", "uploads");
const DOWNLOADS = path.join(ROOT, "private_downloads");

let app;
let cookie;
let snapshot;

function projectForm(fields, files = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const [field, f] of Object.entries(files)) {
    form.append(field, new Blob([f.content], { type: f.type }), f.name);
  }
  return form;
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

test("rejects a new project without a name", async () => {
  const res = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: projectForm({ text: "no name" }),
  });
  assert.equal(res.status, 400);
});

test("two uploads with the same download file name do not overwrite each other", async () => {
  const name = `same-name-${Date.now()}.zip`;
  const a = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: projectForm(
      { name: "First" },
      { projectfile: { name, content: "first file", type: "application/zip" } },
    ),
  });
  const b = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: projectForm(
      { name: "Second" },
      {
        projectfile: { name, content: "second file", type: "application/zip" },
      },
    ),
  });
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);
  const fa = projectService.getProjectById(a.json().project.id).filename;
  const fb = projectService.getProjectById(b.json().project.id).filename;
  assert.notEqual(fa, fb);
  assert.equal(fs.readFileSync(path.join(DOWNLOADS, fa), "utf8"), "first file");
  assert.equal(
    fs.readFileSync(path.join(DOWNLOADS, fb), "utf8"),
    "second file",
  );
});

test("a failed create removes the files it uploaded", async () => {
  const count = () =>
    newFilesSince(snapshot, UPLOADS).length +
    newFilesSince(snapshot, DOWNLOADS).length;
  const before = count();
  const original = projectService.createProject;
  projectService.createProject = () => {
    throw new Error("database is locked");
  };
  try {
    const res = await app.request("POST", "/admin/api/projects", {
      cookie,
      multipart: projectForm(
        { name: "Doomed" },
        {
          image: { name: "card.png", content: pngBytes(), type: "image/png" },
          projectfile: {
            name: `doomed-${Date.now()}.zip`,
            content: "x",
            type: "application/zip",
          },
        },
      ),
    });
    assert.equal(res.status, 500);
  } finally {
    projectService.createProject = original;
  }
  await settle();
  assert.equal(count(), before);
});

test("the update reply is the stored row, without stray request fields", async () => {
  projectService.createProject({
    id: "reply-shape",
    name: "Reply shape",
    text: "",
    filename: "",
    image: "",
    description: "",
  });
  const res = await app.request("PUT", "/admin/api/projects/reply-shape", {
    cookie,
    multipart: projectForm({
      name: "Renamed",
      tags: "a, b",
      delete_images: "x",
    }),
  });
  assert.equal(res.status, 200);
  const { project } = res.json();
  assert.equal(project.name, "Renamed");
  assert.equal("tags" in project, false);
  assert.equal("delete_images" in project, false);
});

test("a failed update keeps the old card image and removes the new upload", async () => {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const oldFile = path.join(UPLOADS, `old-card-${Date.now()}.png`);
  fs.writeFileSync(oldFile, pngBytes());
  projectService.createProject({
    id: "update-fails",
    name: "Update fails",
    text: "",
    filename: "",
    image: `/uploads/${path.basename(oldFile)}`,
    description: "",
  });
  const uploadsBefore = newFilesSince(snapshot, UPLOADS).length;

  const original = projectService.updateProject;
  projectService.updateProject = () => {
    throw new Error("database is locked");
  };
  try {
    const res = await app.request("PUT", "/admin/api/projects/update-fails", {
      cookie,
      multipart: projectForm(
        { name: "Update fails" },
        { image: { name: "new.png", content: pngBytes(), type: "image/png" } },
      ),
    });
    assert.equal(res.status, 500);
  } finally {
    projectService.updateProject = original;
  }
  await settle();
  assert.ok(
    fs.existsSync(oldFile),
    "the old card image must survive a failed update",
  );
  assert.equal(newFilesSince(snapshot, UPLOADS).length, uploadsBefore);
});

test("deleting a project removes its card image and download file", async () => {
  const res = await app.request("POST", "/admin/api/projects", {
    cookie,
    multipart: projectForm(
      { name: "To delete" },
      {
        image: { name: "card.png", content: pngBytes(), type: "image/png" },
        projectfile: {
          name: `delete-me-${Date.now()}.zip`,
          content: "x",
          type: "application/zip",
        },
      },
    ),
  });
  assert.equal(res.status, 201);
  const stored = projectService.getProjectById(res.json().project.id);
  const imageFile = path.join(ROOT, "public", stored.image);
  const downloadFile = path.join(DOWNLOADS, stored.filename);
  assert.ok(fs.existsSync(imageFile));
  assert.ok(fs.existsSync(downloadFile));

  const del = await app.request("DELETE", `/admin/api/projects/${stored.id}`, {
    cookie,
  });
  assert.equal(del.status, 200);
  await settle();
  assert.equal(fs.existsSync(imageFile), false);
  assert.equal(fs.existsSync(downloadFile), false);
});

function seedOrder(prefix) {
  for (const n of [1, 2, 3]) {
    projectService.createProject({
      id: `${prefix}-${n}`,
      name: `${prefix} ${n}`,
      text: "",
      filename: "",
      image: "",
      description: "",
    });
  }
  return projectService.getAllProjects().map((p) => p.id);
}

test("rejects a reorder with duplicate IDs and leaves the order alone", async () => {
  const order = seedOrder("dup");
  const res = await app.request("POST", "/admin/api/projects/reorder", {
    cookie,
    json: { order: [order[0], order[0]], startIndex: 0 },
  });
  assert.equal(res.status, 400);
  assert.deepEqual(
    projectService.getAllProjects().map((p) => p.id),
    order,
  );
});

test("rejects a reorder whose IDs are not the projects on that page", async () => {
  const order = projectService.getAllProjects().map((p) => p.id);
  const res = await app.request("POST", "/admin/api/projects/reorder", {
    cookie,
    json: { order: ["not-a-project", order[1]], startIndex: 0 },
  });
  assert.equal(res.status, 400);
  assert.deepEqual(
    projectService.getAllProjects().map((p) => p.id),
    order,
  );
});

test("rejects a reorder that starts past the end of the list", async () => {
  const order = projectService.getAllProjects().map((p) => p.id);
  const res = await app.request("POST", "/admin/api/projects/reorder", {
    cookie,
    json: { order: [order[0]], startIndex: 9999 },
  });
  assert.equal(res.status, 400);
});
