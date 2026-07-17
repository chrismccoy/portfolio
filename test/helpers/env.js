const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "correct horse battery";

function setupEnv(overrides = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-test-"));
  const dbPath = path.join(tmp, "test.db");
  const defaults = {
    NODE_ENV: "test",
    PORT: "0",
    DB_PATH: dbPath,
    SESSION_SECRET: "test-session-secret-not-used-anywhere-else",
    SESSION_MAX_AGE_MS: "3600000",
    ADMIN_USERNAME,
    ADMIN_PASSWORD,
    ADMIN_ALLOWED_IPS: "",
    TRUST_PROXY: "",
    AUTH_RATE_LIMIT_WINDOW_MS: "60000",
    AUTH_RATE_LIMIT_MAX: "1000",
    CONTACT_RATE_LIMIT_WINDOW_MS: "60000",
    CONTACT_RATE_LIMIT_MAX: "1000",
    UPLOAD_MAX_BYTES: "",
    IMAGE_UPLOAD_MAX_BYTES: "",
    SENDMAIL_PATH: "",
    MAINTENANCE_RETRY_AFTER_SECONDS: "",
  };
  for (const [key, value] of Object.entries({ ...defaults, ...overrides })) {
    process.env[key] = value;
  }
  process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
  return { tmp, dbPath };
}

module.exports = { setupEnv, ADMIN_USERNAME, ADMIN_PASSWORD };
