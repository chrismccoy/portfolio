const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const Database = require("better-sqlite3");
const { snapshotFiles, removeNewFiles } = require("./helpers/app");

const ROOT = path.join(__dirname, "..");
const MANAGE = path.join(ROOT, "scripts", "manageProjects.js");
const TEST_EMAIL = path.join(ROOT, "scripts", "test-email.js");
const DOWNLOADS = path.join(ROOT, "private_downloads");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-cli-"));
const dbPath = path.join(tmp, "cli.db");
let snapshot;

test.before(() => {
  snapshot = snapshotFiles();
});
test.after(() => {
  removeNewFiles(snapshot);
  fs.rmSync(path.join(ROOT, "public", "escape"), {
    recursive: true,
    force: true,
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

function run(script, args, opts = {}) {
  const env = {
    PATH: process.env.PATH,
    HOME: tmp,
    DB_PATH: dbPath,
    ...(opts.env || {}),
  };
  for (const key of Object.keys(env))
    if (env[key] === undefined) delete env[key];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: opts.cwd || tmp,
      env,
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.stdin.end(opts.input || "");
    const timer = setTimeout(() => child.kill("SIGKILL"), 15000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

function projectRow(id) {
  if (!fs.existsSync(dbPath)) return undefined;
  const db = new Database(dbPath, { readonly: true });
  try {
    return db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
  } finally {
    db.close();
  }
}

function projectIds() {
  if (!fs.existsSync(dbPath)) return [];
  const db = new Database(dbPath, { readonly: true });
  try {
    return db
      .prepare("SELECT id FROM projects")
      .all()
      .map((r) => r.id);
  } finally {
    db.close();
  }
}

test("manageProjects reads DB_PATH from .env before opening the database", async () => {
  const dir = fs.mkdtempSync(path.join(tmp, "envdir-"));
  const fromEnv = path.join(dir, "from-env.db");
  fs.writeFileSync(path.join(dir, ".env"), `DB_PATH=${fromEnv}\n`);
  const result = await run(MANAGE, ["--help"], {
    cwd: dir,
    env: { DB_PATH: undefined },
  });
  assert.equal(result.code, 0, result.output);
  assert.ok(
    fs.existsSync(fromEnv),
    "the database named in .env must be the one opened",
  );
});

test("manageProjects help names the real database location", async () => {
  const result = await run(MANAGE, ["--help"]);
  assert.match(result.output, /data\/portfolio\.db/);
});

test("an option value containing = is kept whole", async () => {
  const result = await run(MANAGE, [
    "--name=Equals",
    "--site-url=https://x.test/?a=b&c=d",
  ]);
  assert.equal(result.code, 0, result.output);
  assert.equal(projectRow("equals").site_url, "https://x.test/?a=b&c=d");
});

test("an --id that is not a plain slug is refused", async () => {
  const result = await run(MANAGE, ["--name=Escape", "--id=../escape"]);
  assert.notEqual(result.code, 0);
  assert.equal(projectRow("../escape"), undefined);
});

test("a name without Latin letters still gets a usable ID", async () => {
  const result = await run(MANAGE, ["--name=日本"]);
  assert.equal(result.code, 0, result.output);
  assert.equal(projectIds().includes(""), false);
  assert.ok(projectIds().some((id) => /^project-\d+$/.test(id)));
});

test("a missing screenshot stops the add before anything is saved", async () => {
  const result = await run(MANAGE, [
    "--name=Gallery Missing",
    "--gallery=/no/such/shot.png",
  ]);
  assert.notEqual(result.code, 0);
  assert.equal(projectRow("gallery-missing"), undefined);
});

test("a bare download file name must exist in private_downloads", async () => {
  const result = await run(MANAGE, [
    "--name=No Download",
    "--filename=not-there-at-all.zip",
  ]);
  assert.notEqual(result.code, 0);
  assert.equal(projectRow("no-download"), undefined);
});

test("copying a download file never overwrites an existing one", async () => {
  fs.mkdirSync(DOWNLOADS, { recursive: true });
  const name = `cli-dup-${Date.now()}.zip`;
  const existing = path.join(DOWNLOADS, name);
  fs.writeFileSync(existing, "already here");
  const source = path.join(tmp, name);
  fs.writeFileSync(source, "new upload");

  const result = await run(MANAGE, [
    "--name=Dup Download",
    `--filename=${source}`,
  ]);
  assert.equal(result.code, 0, result.output);
  assert.equal(fs.readFileSync(existing, "utf8"), "already here");
  const stored = projectRow("dup-download").filename;
  assert.notEqual(stored, name);
  assert.equal(
    fs.readFileSync(path.join(DOWNLOADS, stored), "utf8"),
    "new upload",
  );
});

function closedPort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function emailDb(extra) {
  const file = path.join(tmp, `email-${Date.now()}-${Math.random()}.db`);
  const db = new Database(file);
  db.exec(
    "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')",
  );
  const insert = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
  const settings = {
    email_use_sendmail: "0",
    email_host: "127.0.0.1",
    email_port: String(await closedPort()),
    ...extra,
  };
  for (const [k, v] of Object.entries(settings)) insert.run(k, v);
  db.close();
  return file;
}

test("test-email exits with 1 when the message cannot be sent", async () => {
  const db = await emailDb({ email_from_email: "site@example.com" });
  const result = await run(TEST_EMAIL, ["nobody@example.invalid"], {
    env: { DB_PATH: db },
  });
  assert.equal(result.code, 1, result.output);
});

test("test-email stops before sending when no From address is set", async () => {
  const db = await emailDb({});
  const result = await run(TEST_EMAIL, ["nobody@example.invalid"], {
    env: { DB_PATH: db },
  });
  assert.equal(result.code, 1, result.output);
  assert.equal(result.output.includes("Attempting to send"), false);
});
