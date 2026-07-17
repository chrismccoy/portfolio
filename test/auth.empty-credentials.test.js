const { setupEnv } = require("./helpers/env");
setupEnv({ ADMIN_USERNAME: "", ADMIN_PASSWORD: "" });

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { ROOT } = require("./helpers/app");

const adminAuth = require(path.join(ROOT, "services/adminAuth.service"));

test("an empty username and password do not log in when no credentials are configured", async () => {
  assert.equal(await adminAuth.checkLogin("", ""), false);
  assert.equal(await adminAuth.checkLogin(undefined, undefined), false);
});
