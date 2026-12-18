const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const Database = require("better-sqlite3");

const ROOT = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-startup-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function run(args, env, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: tmp,
      env: { PATH: process.env.PATH, HOME: tmp, ...env },
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, timedOut, output });
    });
  });
}

test("the server refuses to start without SESSION_SECRET", async () => {
  const result = await run([path.join(ROOT, "server.js")], {
    SESSION_SECRET: "",
    PORT: "0",
    DB_PATH: path.join(tmp, "no-secret.db"),
  });
  assert.equal(
    result.timedOut,
    false,
    "the server must exit instead of serving",
  );
  assert.notEqual(result.code, 0);
  assert.match(result.output, /SESSION_SECRET/);
});

test("a DB_PATH in a folder that does not exist yet still opens", async () => {
  const dbPath = path.join(tmp, "nested", "deeper", "app.db");
  const result = await run(
    ["-e", `require(${JSON.stringify(path.join(ROOT, "db/database"))})`],
    {
      DB_PATH: dbPath,
    },
  );
  assert.equal(result.code, 0, result.output);
  assert.ok(fs.existsSync(dbPath));
});

test("an older database gets the columns added since it was created", async () => {
  const dbPath = path.join(tmp, "old.db");
  const old = new Database(dbPath);
  old.exec(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE project_images (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, path TEXT NOT NULL);
    INSERT INTO projects (id, name) VALUES ('legacy', 'Legacy');
  `);
  old.close();

  const script = `
    const db = require(${JSON.stringify(path.join(ROOT, "db/database"))});
    const cols = (t) => db.prepare("PRAGMA table_info(" + t + ")").all().map((c) => c.name);
    console.log(JSON.stringify({
      projects: cols("projects"),
      images: cols("project_images"),
      version: db.pragma("user_version", { simple: true }),
      legacy: db.prepare("SELECT noindex, sticky FROM projects WHERE id = 'legacy'").get(),
    }));
  `;
  const result = await run(["-e", script], { DB_PATH: dbPath });
  assert.equal(result.code, 0, result.output);
  const info = JSON.parse(result.output.trim().split("\n").pop());
  for (const col of [
    "text",
    "filename",
    "image",
    "description",
    "sticky",
    "sort_order",
    "note",
    "category_id",
    "site_url",
    "live_demo",
    "noindex",
    "created_at",
  ]) {
    assert.ok(info.projects.includes(col), `projects.${col} is missing`);
  }
  assert.ok(info.images.includes("thumb_path"));
  assert.ok(info.version >= 1);
  assert.deepEqual(info.legacy, { noindex: 0, sticky: 0 });
});
