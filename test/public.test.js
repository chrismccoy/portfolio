const { setupEnv } = require("./helpers/env");
setupEnv({ MAINTENANCE_RETRY_AFTER_SECONDS: "120" });

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {
  ROOT,
  startApp,
  snapshotFiles,
  removeNewFiles,
  settle,
} = require("./helpers/app");

const projectService = require(path.join(ROOT, "services/project.service"));
const tagService = require(path.join(ROOT, "services/tag.service"));
const settingsService = require(path.join(ROOT, "services/settings.service"));

let app;
let snapshot;

test.before(async () => {
  snapshot = snapshotFiles();
  app = await startApp();
});

test.after(async () => {
  await app.close();
  await settle();
  removeNewFiles(snapshot);
});

test("a page past the end of an empty grid redirects to the first page", async () => {
  const res = await app.request("GET", "/page/5");
  assert.equal(res.status, 302);
  assert.equal(res.headers.location, "/");
});

test("an unknown project answers 404", async () => {
  const res = await app.request("GET", "/project/does-not-exist");
  assert.equal(res.status, 404);
});

test("an unknown category answers 404", async () => {
  const res = await app.request("GET", "/category/does-not-exist");
  assert.equal(res.status, 404);
});

test("an unknown tag answers 404", async () => {
  const res = await app.request("GET", "/tag/does-not-exist");
  assert.equal(res.status, 404);
});

test("the sitemap does not echo markup from the Host header", async () => {
  const res = await app.request("GET", "/sitemap.xml", {
    headers: { host: 'evil.example"><script>alert(1)</script>' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.text.includes("<script>"), false);
});

test("robots.txt does not use a malformed Host header", async () => {
  const res = await app.request("GET", "/robots.txt", {
    headers: { host: "evil.example/<x>" },
  });
  assert.equal(res.text.includes("evil.example"), false);
});

test("the sitemap lists only tags that have listed projects", async () => {
  const base = { text: "", filename: "", image: "", description: "" };
  projectService.createProject({ ...base, id: "listed", name: "Listed" });
  projectService.createProject({
    ...base,
    id: "unlisted",
    name: "Unlisted",
    noindex: 1,
  });
  tagService.setProjectTags("listed", "shown");
  tagService.setProjectTags("unlisted", "hidden");

  const res = await app.request("GET", "/sitemap.xml");
  assert.match(res.text, /\/tag\/shown</);
  assert.equal(res.text.includes("/tag/hidden"), false);
});

test("the sitemap is not served while search engines are discouraged", async () => {
  settingsService.setMany({ seo_discourage: "1" });
  try {
    const res = await app.request("GET", "/sitemap.xml");
    assert.equal(res.status, 404);
  } finally {
    settingsService.setMany({ seo_discourage: "0" });
  }
});

test("a contact form post with no parsable body answers 400, not 500", async () => {
  const res = await app.request("POST", "/contact/send", {
    body: "name=x",
    headers: { "content-type": "text/plain" },
  });
  assert.equal(res.status, 400);
});

test("a malformed JSON body gets a JSON error reply", async () => {
  const res = await app.request("POST", "/contact/send", {
    body: "{not json",
    headers: { "content-type": "application/json" },
  });
  assert.equal(res.status, 400);
  assert.match(res.headers["content-type"], /application\/json/);
});

test("the maintenance page sends the configured Retry-After", async () => {
  settingsService.setMany({ maintenance_mode: "1" });
  try {
    const res = await app.request("GET", "/");
    assert.equal(res.status, 503);
    assert.equal(res.headers["retry-after"], "120");
  } finally {
    settingsService.setMany({ maintenance_mode: "0" });
  }
});

test("a stored file name that points at the download folder itself is never sent", async () => {
  const express = require("express");
  const downloadDir = path.join(ROOT, "private_downloads");
  const original = express.response.download;
  const sent = [];
  express.response.download = function (file, ...rest) {
    sent.push(path.resolve(file));
    return original.call(this, file, ...rest);
  };
  try {
    const base = { text: "", image: "", description: "" };
    for (const [id, filename] of [
      ["dl-slash", "/"],
      ["dl-dot", "."],
    ]) {
      projectService.createProject({ ...base, id, name: id, filename });
      const res = await app.request("GET", `/download/project/${id}`);
      assert.equal(res.status, 404);
    }
  } finally {
    express.response.download = original;
  }
  assert.equal(
    sent.includes(path.resolve(downloadDir)),
    false,
    "the folder must not reach res.download()",
  );
});
