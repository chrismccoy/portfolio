const { setupEnv, ADMIN_PASSWORD } = require("./helpers/env");
setupEnv();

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

const adminAuth = require(path.join(ROOT, "services/adminAuth.service"));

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

test("an unauthenticated admin API request gets a JSON 401", async () => {
  const res = await app.request("GET", "/admin/api/projects/anything");
  assert.equal(res.status, 401);
  assert.equal(res.json().success, false);
});

test("logging in issues a new session ID", async () => {
  const first = await app.login();
  const res = await app.request("POST", "/admin/login", {
    json: { username: "admin", password: ADMIN_PASSWORD },
    cookie: first,
  });
  assert.equal(res.status, 200);
  assert.ok(res.cookie, "login must set a session cookie");
  assert.notEqual(res.cookie, first);

  const stale = await app.request("GET", "/admin/api/projects/anything", {
    cookie: first,
  });
  assert.equal(stale.status, 401, "the pre-login session ID must stop working");
});

test("rejects a new password that is not a string", async () => {
  const result = await adminAuth.changeCredentials({
    currentPassword: ADMIN_PASSWORD,
    newUsername: "",
    newPassword: ["a", "a", "a", "a", "a", "a", "a", "a"],
  });
  assert.equal(result.success, false);
  assert.equal(await adminAuth.checkLogin("admin", ADMIN_PASSWORD), true);
});

test("changing the password signs out other sessions but keeps the current one", async () => {
  const mine = await app.login();
  const other = await app.login();

  const res = await app.request("POST", "/admin/api/account", {
    cookie: mine,
    json: {
      current_password: ADMIN_PASSWORD,
      new_password: "a brand new password",
      confirm_password: "a brand new password",
    },
  });
  assert.equal(res.status, 200);

  const otherRes = await app.request("GET", "/admin/api/projects/none", {
    cookie: other,
  });
  assert.equal(otherRes.status, 401);
  const mineRes = await app.request("GET", "/admin/api/projects/none", {
    cookie: mine,
  });
  assert.equal(mineRes.status, 404);
});
