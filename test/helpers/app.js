const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { ADMIN_USERNAME, ADMIN_PASSWORD } = require("./env");

const ROOT = path.join(__dirname, "..", "..");

const WRITABLE_DIRS = [
  path.join(ROOT, "public", "uploads"),
  path.join(ROOT, "public", "galleries"),
  path.join(ROOT, "private_downloads"),
  path.join(ROOT, "sessions"),
];

function listFiles(dirs) {
  const found = new Set();
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else found.add(full);
    }
  };
  dirs.forEach(walk);
  return found;
}

function listGalleryDirs() {
  const galleries = path.join(ROOT, "public", "galleries");
  if (!fs.existsSync(galleries)) return [];
  return fs
    .readdirSync(galleries)
    .map((entry) => path.join(galleries, entry))
    .filter((dir) => fs.statSync(dir).isDirectory());
}

function snapshotFiles() {
  const snapshot = listFiles(WRITABLE_DIRS);
  snapshot.galleryDirs = new Set(listGalleryDirs());
  return snapshot;
}

function newFilesSince(snapshot, dir) {
  const now = listFiles(dir ? [dir] : WRITABLE_DIRS);
  return [...now].filter((f) => !snapshot.has(f));
}

function removeNewFiles(snapshot) {
  for (const file of newFilesSince(snapshot)) fs.rmSync(file, { force: true });
  const kept = snapshot.galleryDirs || new Set();
  for (const dir of listGalleryDirs()) {
    if (!kept.has(dir) && listFiles([dir]).size === 0) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

function settle(ms = 100) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pngBytes(minBytes = 0) {
  const base = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
      "1f15c4890000000d49444154789c6360f8cfc00000030101009c1d4c3f0000000049454e44ae426082",
    "hex",
  );
  if (base.length >= minBytes) return base;
  return Buffer.concat([base, Buffer.alloc(minBytes - base.length)]);
}

function sessionCookie(setCookie) {
  const line = (setCookie || []).find((c) => c.startsWith("connect.sid="));
  return line ? line.split(";")[0] : undefined;
}

async function startApp() {
  const app = require(path.join(ROOT, "server.js"));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  async function request(method, urlPath, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    let body = opts.body;
    if (opts.json !== undefined) {
      body = JSON.stringify(opts.json);
      headers["content-type"] = "application/json";
    } else if (opts.form) {
      body = new URLSearchParams(opts.form).toString();
      headers["content-type"] = "application/x-www-form-urlencoded";
    } else if (opts.multipart) {
      const encoded = new Response(opts.multipart);
      body = Buffer.from(await encoded.arrayBuffer());
      headers["content-type"] = encoded.headers.get("content-type");
    }
    if (opts.cookie) headers.cookie = opts.cookie;
    const hasOrigin = Object.keys(headers).some(
      (h) => h.toLowerCase() === "origin",
    );
    if (
      method !== "GET" &&
      method !== "HEAD" &&
      !hasOrigin &&
      opts.origin !== null
    ) {
      headers.origin = base;
    }

    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          method,
          path: urlPath,
          headers,
          agent: false,
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            resolve({
              status: res.statusCode,
              headers: res.headers,
              text,
              json: () => JSON.parse(text),
              cookie: sessionCookie(res.headers["set-cookie"]),
            });
          });
        },
      );
      req.on("error", reject);
      if (body) req.write(body);
      req.end();
    });
  }

  async function login(password = ADMIN_PASSWORD, cookie) {
    const res = await request("POST", "/admin/login", {
      json: { username: ADMIN_USERNAME, password },
      cookie,
    });
    if (res.status !== 200)
      throw new Error(`login failed: ${res.status} ${res.text}`);
    return res.cookie || cookie;
  }

  function close() {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { base, port, request, login, close };
}

module.exports = {
  ROOT,
  startApp,
  snapshotFiles,
  newFilesSince,
  removeNewFiles,
  settle,
  pngBytes,
};
