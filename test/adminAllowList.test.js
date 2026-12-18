const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const SERVER = path.join(ROOT, "server.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-allowlist-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const LOGIN = "/admin/login";
const ADMIN_FILES = [
  "/js/admin-dashboard.js",
  "/js/tag-input.js",
  "/js/markdown-upload.js",
];
const ADMIN_PATHS = [
  ["GET", "/admin", false],
  ["GET", "/admin/", false],
  ["GET", "/admin/login", false],
  ["POST", "/admin/login", false],
  ["POST", "/admin/logout", false],
  ["GET", "/admin/dashboard", false],
  ["GET", "/admin/dashboard/page/2", false],
  ["GET", "/admin/projects/add", false],
  ["GET", "/admin/projects/some-project/edit", false],
  ["GET", "/admin/categories", false],
  ["GET", "/admin/settings", false],
  ["GET", "/admin/no-such-page", false],
  ["POST", "/admin/api/categories", true],
  ["PUT", "/admin/api/categories/abc", true],
  ["DELETE", "/admin/api/categories/abc", true],
  ["POST", "/admin/api/settings", true],
  ["POST", "/admin/api/settings/default-thumbnail", true],
  ["POST", "/admin/api/settings/default-thumbnail/remove", true],
  ["POST", "/admin/api/settings/og-image", true],
  ["POST", "/admin/api/settings/og-image/remove", true],
  ["POST", "/admin/api/account", true],
  ["GET", "/admin/api/projects/some-project", true],
  ["POST", "/admin/api/projects", true],
  ["POST", "/admin/api/projects/reorder", true],
  ["PUT", "/admin/api/projects/some-project", true],
  ["DELETE", "/admin/api/projects/some-project", true],
  ["GET", "/ADMIN/API/projects/some-project", true],
  ...ADMIN_FILES.map((url) => ["GET", url, false]),
];
const PUBLIC_PATHS = [
  "/",
  "/page/2",
  "/contact/",
  "/robots.txt",
  "/sitemap.xml",
  "/project/no-such-project",
  "/no-such-page",
  "/css/app.css",
  "/images/placeholder.svg",
  "/js/contact-handler.js",
  "/js/gallery-lightbox.js",
];

const RESTRICTED = { ADMIN_ALLOWED_IPS: "203.0.113.4", TRUST_PROXY: "1" };

const fileText = (url) =>
  fs.readFileSync(path.join(ROOT, "public", url), "utf8");
const fileMarker = (url) => fileText(url).trim().slice(0, 80);

const hasLoginForm = (html) =>
  /name="password"|name="username"|id="login-form"|Welcome back/.test(html);

let dbCounter = 0;

function childEnv(port, env) {
  dbCounter += 1;
  return {
    PATH: process.env.PATH,
    HOME: tmp,
    NODE_ENV: "test",
    PORT: String(port),
    DB_PATH: path.join(tmp, `db-${dbCounter}.db`),
    SESSION_SECRET: "test-session-secret-not-used-anywhere-else",
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD: "correct horse battery",
    ADMIN_ALLOWED_IPS: "",
    ADMIN_IP_ALLOWLIST: "",
    TRUST_PROXY: "",
    AUTH_RATE_LIMIT_MAX: "1000",
    CONTACT_RATE_LIMIT_MAX: "1000",
    ...env,
  };
}

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function request(port, method, rawPath, { xff, headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path: rawPath,
        agent: false,
        headers: {
          ...(xff === undefined ? {} : { "x-forwarded-for": xff }),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode, headers: res.headers, text });
        });
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

async function startApp(env) {
  const port = await freePort();
  const child = spawn(process.execPath, [SERVER], {
    cwd: tmp,
    env: childEnv(port, env),
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  const exited = new Promise((resolve) =>
    child.on("exit", (code) => resolve(code)),
  );
  const deadline = Date.now() + 15000;
  for (;;) {
    const code = await Promise.race([
      exited,
      new Promise((r) => setTimeout(() => r("tick"), 50)),
    ]);
    if (code !== "tick")
      throw new Error(`server exited early (${code}): ${stderr}`);
    try {
      await request(port, "GET", "/css/app.css");
      break;
    } catch {
      if (Date.now() > deadline) {
        child.kill("SIGKILL");
        throw new Error("server did not start");
      }
    }
  }
  const send = (method, rawPath, opts) => request(port, method, rawPath, opts);
  const stop = async () => {
    child.kill("SIGKILL");
    await exited;
  };
  return { send, stop };
}

async function runWithApp(env, fn) {
  const app = await startApp(env);
  try {
    return await fn(app);
  } finally {
    await app.stop();
  }
}

const withApp = (env, fn) => () => runWithApp(env, fn);

async function startFailure(env) {
  const port = await freePort();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SERVER], {
      cwd: tmp,
      env: childEnv(port, env),
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    let timedOut = false;
    const killer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, 15000);
    child.on("exit", (code) => {
      clearTimeout(killer);
      resolve({ code, stderr, timedOut });
    });
  });
}

function loadAdminAccess(env) {
  return require("../config/adminAccess").loadAdminAccess(env);
}

test("C1: list unset gives an empty list", () => {
  assert.deepEqual(loadAdminAccess({}).adminAllowedIps, []);
});

test("C2: entries are trimmed and blanks dropped", () => {
  const { adminAllowedIps } = loadAdminAccess({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: " 203.0.113.4 ,, 198.51.100.7,",
  });
  assert.deepEqual(adminAllowedIps, ["203.0.113.4", "198.51.100.7"]);
});

test("C3: IPv6 is lowercased", () => {
  const { adminAllowedIps } = loadAdminAccess({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: "2001:DB8::1",
  });
  assert.deepEqual(adminAllowedIps, ["2001:db8::1"]);
});

test("C4: IPv4-mapped IPv6 is stored as IPv4", () => {
  const { adminAllowedIps } = loadAdminAccess({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: "::ffff:203.0.113.4",
  });
  assert.deepEqual(adminAllowedIps, ["203.0.113.4"]);
});

test("C5: CIDR entries are masked to their network", () => {
  const { adminAllowedIps } = loadAdminAccess({
    TRUST_PROXY: "1",
    ADMIN_ALLOWED_IPS: "192.168.1.77/24, 2001:db8::/32",
  });
  assert.deepEqual(adminAllowedIps, ["192.168.1.0/24", "2001:db8::/32"]);
});

test("C6: bad entries fail configuration naming ADMIN_ALLOWED_IPS", () => {
  for (const bad of ["203.0.113.4, nonsense", "192.168.1.0/33"]) {
    assert.throws(
      () => loadAdminAccess({ TRUST_PROXY: "1", ADMIN_ALLOWED_IPS: bad }),
      (error) => /ADMIN_ALLOWED_IPS/.test(error.message),
      bad,
    );
  }
});

test("C6: a bad entry stops the server at startup", async () => {
  for (const bad of ["203.0.113.4, nonsense", "192.168.1.0/33"]) {
    const { code, stderr, timedOut } = await startFailure({
      TRUST_PROXY: "1",
      ADMIN_ALLOWED_IPS: bad,
    });
    assert.equal(timedOut, false, bad);
    assert.notEqual(code, 0, bad);
    assert.match(stderr, /ADMIN_ALLOWED_IPS/, bad);
  }
});

test("C7: a list without TRUST_PROXY fails configuration naming both variables", () => {
  for (const trust of [undefined, "", " ", "0", "false", "FALSE", "-1"]) {
    assert.throws(
      () =>
        loadAdminAccess({
          TRUST_PROXY: trust,
          ADMIN_ALLOWED_IPS: "203.0.113.4",
        }),
      (error) =>
        /ADMIN_ALLOWED_IPS/.test(error.message) &&
        /TRUST_PROXY/.test(error.message),
      String(trust),
    );
  }
});

test("C7: the production default for TRUST_PROXY does not count as set for the list", () => {
  assert.throws(
    () =>
      loadAdminAccess({
        NODE_ENV: "production",
        ADMIN_ALLOWED_IPS: "203.0.113.4",
      }),
    (error) =>
      /ADMIN_ALLOWED_IPS/.test(error.message) &&
      /TRUST_PROXY/.test(error.message),
  );
});

test("C7: a list without TRUST_PROXY stops the server at startup", async () => {
  for (const trust of ["", "0"]) {
    const { code, stderr, timedOut } = await startFailure({
      ADMIN_ALLOWED_IPS: "203.0.113.4",
      TRUST_PROXY: trust,
    });
    assert.equal(timedOut, false, trust);
    assert.notEqual(code, 0, trust);
    assert.match(stderr, /ADMIN_ALLOWED_IPS/, trust);
    assert.match(stderr, /TRUST_PROXY/, trust);
  }
});

test("C8: TRUST_PROXY with no list is fine", () => {
  assert.doesNotThrow(() => loadAdminAccess({ TRUST_PROXY: "1" }));
  for (const trust of ["1", "+1", "true", "TRUE", "loopback", "10.0.0.0/8"]) {
    assert.doesNotThrow(
      () =>
        loadAdminAccess({
          TRUST_PROXY: trust,
          ADMIN_ALLOWED_IPS: "203.0.113.4",
        }),
      trust,
    );
  }
});

test(
  "C8: TRUST_PROXY with no list starts the server",
  withApp({ TRUST_PROXY: "1" }, async ({ send }) => {
    assert.equal((await send("GET", LOGIN)).status, 200);
  }),
);

test("T1: TRUST_PROXY values are parsed without crashing", () => {
  const {
    parseTrustProxy,
    loadAdminAccess: load,
  } = require("../config/adminAccess");
  assert.equal(parseTrustProxy(undefined), undefined);
  assert.equal(parseTrustProxy(""), undefined);
  assert.equal(parseTrustProxy("  "), undefined);
  assert.equal(parseTrustProxy("true"), true);
  assert.equal(parseTrustProxy(" True "), true);
  assert.equal(parseTrustProxy("false"), false);
  assert.equal(parseTrustProxy("FALSE"), false);
  assert.equal(parseTrustProxy("0"), 0);
  assert.equal(parseTrustProxy("2"), 2);
  assert.equal(parseTrustProxy("+1"), 1);
  assert.equal(parseTrustProxy("-1"), -1);
  assert.equal(parseTrustProxy("loopback"), "loopback");
  assert.equal(load({}).trustProxy, false);
  assert.equal(load({ NODE_ENV: "production" }).trustProxy, 1);
  assert.equal(
    load({ NODE_ENV: "production", TRUST_PROXY: "0" }).trustProxy,
    0,
  );
  assert.equal(load({ TRUST_PROXY: "true" }).trustProxy, true);
});

test("T2: TRUST_PROXY=-1 and +1 start the server", async () => {
  for (const trust of ["-1", "+1", "TRUE"]) {
    await runWithApp({ TRUST_PROXY: trust }, async ({ send }) => {
      assert.equal((await send("GET", LOGIN)).status, 200, trust);
    });
  }
});

test(
  "T3: TRUST_PROXY=true with a list starts and honours X-Forwarded-For",
  withApp(
    { ADMIN_ALLOWED_IPS: "203.0.113.4", TRUST_PROXY: "true" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.4" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.9" })).status,
        403,
      );
    },
  ),
);

test(
  "T4: TRUST_PROXY=loopback with a list honours a local proxy",
  withApp(
    { ADMIN_ALLOWED_IPS: "203.0.113.7", TRUST_PROXY: "loopback" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.7" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.1" })).status,
        403,
      );
    },
  ),
);

test("O1: the old ADMIN_IP_ALLOWLIST name is no longer read", async () => {
  await runWithApp(
    { ADMIN_IP_ALLOWLIST: "198.51.100.250", TRUST_PROXY: "1" },
    async ({ send }) => {
      const res = await send("GET", LOGIN);
      assert.equal(res.status, 200);
      assert.match(res.text, /name="password"/);
    },
  );
  assert.deepEqual(
    loadAdminAccess({ ADMIN_IP_ALLOWLIST: "198.51.100.250" }).adminAllowedIps,
    [],
  );
});

test("R5: a list of only separators means no restriction and needs no proxy", async () => {
  assert.deepEqual(
    loadAdminAccess({ ADMIN_ALLOWED_IPS: " , ," }).adminAllowedIps,
    [],
  );
  await runWithApp(
    { ADMIN_ALLOWED_IPS: " , ,", TRUST_PROXY: "0" },
    async ({ send }) => {
      assert.equal((await send("GET", LOGIN)).status, 200);
    },
  );
});

test(
  "A1: list unset leaves the login open",
  withApp({}, async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.status, 200);
    assert.match(res.text, /name="password"/);
  }),
);

test(
  "A2: the direct address is allowed when listed",
  withApp(
    { ADMIN_ALLOWED_IPS: "203.0.113.4, 127.0.0.1", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal((await send("GET", LOGIN)).status, 200);
    },
  ),
);

test(
  "A3: a mapped IPv4 address matches its IPv4 entry",
  withApp(
    { ADMIN_ALLOWED_IPS: "198.51.100.7", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "::ffff:198.51.100.7" })).status,
        200,
      );
    },
  ),
);

test(
  "A4: loopback range allows the local address",
  withApp(
    { ADMIN_ALLOWED_IPS: "127.0.0.0/8", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal((await send("GET", LOGIN)).status, 200);
    },
  ),
);

test(
  "A5: a range that excludes the address is refused",
  withApp(
    { ADMIN_ALLOWED_IPS: "10.0.0.0/8", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal((await send("GET", LOGIN)).status, 403);
    },
  ),
);

test(
  "A6: IPv4 range edges",
  withApp(
    { ADMIN_ALLOWED_IPS: "203.0.113.0/24", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.99" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.114.1" })).status,
        403,
      );
    },
  ),
);

test(
  "A7: IPv6 range edges",
  withApp(
    { ADMIN_ALLOWED_IPS: "2001:db8::/32", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "2001:db8:5::9" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "2001:db9::9" })).status,
        403,
      );
    },
  ),
);

test(
  "A8: single address and range together",
  withApp(
    { ADMIN_ALLOWED_IPS: "198.51.100.7, 203.0.113.0/24", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.7" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "203.0.113.8" })).status,
        200,
      );
      assert.equal(
        (await send("GET", LOGIN, { xff: "198.51.100.8" })).status,
        403,
      );
    },
  ),
);

test(
  "R3: uppercase IPv6 from the proxy matches",
  withApp(
    { ADMIN_ALLOWED_IPS: "2001:db8::1", TRUST_PROXY: "1" },
    async ({ send }) => {
      assert.equal(
        (await send("GET", LOGIN, { xff: "2001:DB8::1" })).status,
        200,
      );
    },
  ),
);

test(
  "D1 D2 D3 D6 R1 R2 R4: refusal for an address not on the list",
  withApp(RESTRICTED, async ({ send }) => {
    const res = await send("GET", LOGIN);
    assert.equal(res.status, 403);
    assert.ok(!hasLoginForm(res.text));
    assert.doesNotMatch(res.text, /name="password"/);
    assert.match(res.headers["content-type"], /text\/html/);
    assert.match(res.text, /<h1[^>]*>\s*Access denied\s*<\/h1>/);
    assert.match(res.text, /<title>\s*Access denied\s*<\/title>/);
    assert.ok(
      res.text.includes(
        "This address is not on the allow list for this install.",
      ),
    );
    assert.ok(!res.text.includes("127.0.0.1"));
    assert.ok(!res.text.includes("ADMIN_ALLOWED_IPS"));
    assert.ok(!res.text.includes("<script"));
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.headers["x-robots-tag"], "noindex");
    assert.equal(res.headers["set-cookie"], undefined);

    for (const url of [
      "/ADMIN/login",
      "/Admin/login",
      "/admin/LOGIN",
      "/ADMIN",
    ]) {
      const upper = await send("GET", url);
      assert.equal(upper.status, 403, url);
      assert.ok(!hasLoginForm(upper.text), url);
    }

    const spoofed = await send("GET", LOGIN, { xff: "203.0.113.4, 10.0.0.9" });
    assert.equal(spoofed.status, 403);

    const head = await send("HEAD", LOGIN);
    assert.equal(head.status, 403);
    assert.equal(head.headers["cache-control"], "no-store");
    for (const method of ["OPTIONS", "DELETE", "PATCH", "PUT"]) {
      assert.equal((await send(method, LOGIN)).status, 403, method);
    }

    const owner = await send("GET", LOGIN, { xff: "203.0.113.4" });
    assert.equal(owner.status, 200);
    assert.match(owner.text, /name="password"/);
  }),
);

test(
  "D2: the refusal page uses only classes from the compiled CSS and the shared shield",
  withApp(RESTRICTED, async ({ send }) => {
    const res = await send("GET", LOGIN);
    const css = fs.readFileSync(
      path.join(ROOT, "public", "css", "app.css"),
      "utf8",
    );
    const classes = [...res.text.matchAll(/class="([^"]*)"/g)]
      .flatMap((m) => m[1].split(/\s+/))
      .filter(Boolean);
    assert.ok(classes.length > 0);
    for (const name of classes) {
      const escaped = name.replace(/[^a-zA-Z0-9-]/g, (c) => `\\${c}`);
      assert.ok(
        css.includes(`.${escaped}`),
        `class ${name} is not in public/css/app.css`,
      );
    }
    assert.ok(
      res.text.includes(
        '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M12 3v18c-4-2-7-5.5-7-10V6l7-3z" fill="currentColor" stroke="none"/></svg>',
      ),
    );
    assert.match(res.text, /<svg[^>]*aria-hidden="true"/);
  }),
);

test(
  "D4: every admin path is refused, admin APIs with JSON",
  withApp(RESTRICTED, async ({ send }) => {
    for (const [method, url, wantsJson] of ADMIN_PATHS) {
      const body =
        method === "POST" || method === "PUT"
          ? { username: "admin", password: "correct horse battery" }
          : undefined;
      const res = await send(method, url, {
        body,
        headers: { origin: "http://127.0.0.1" },
      });
      assert.equal(res.status, 403, `${method} ${url}`);
      assert.equal(
        res.headers["cache-control"],
        "no-store",
        `${method} ${url}`,
      );
      assert.equal(res.headers["x-robots-tag"], "noindex", `${method} ${url}`);
      assert.equal(res.headers["set-cookie"], undefined, `${method} ${url}`);
      if (wantsJson) {
        assert.deepEqual(
          JSON.parse(res.text),
          { error: "Forbidden" },
          `${method} ${url}`,
        );
      } else {
        assert.ok(!hasLoginForm(res.text), `${method} ${url}`);
        assert.ok(res.text.includes("Access denied"), `${method} ${url}`);
      }
    }
  }),
);

test(
  "D4: a JSON-wanting request to an admin page gets JSON",
  withApp(RESTRICTED, async ({ send }) => {
    const res = await send("GET", "/admin/dashboard", {
      headers: { accept: "application/json" },
    });
    assert.equal(res.status, 403);
    assert.deepEqual(JSON.parse(res.text), { error: "Forbidden" });
  }),
);

test(
  "D4: admin script path variants are refused with 403 for a refused address",
  withApp(RESTRICTED, async ({ send }) => {
    for (const url of ADMIN_FILES) {
      const name = url.slice("/js/".length);
      const marker = fileMarker(url);
      const dot = name.lastIndexOf(".");
      const variants = [
        url,
        `/js//${name}`,
        `//js/${name}`,
        `/js/%${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
        `/js/${name.slice(0, dot)}%2e${name.slice(dot + 1)}`,
        `/js/${name.slice(0, dot)}%2E${name.slice(dot + 1)}`,
        `/js/./${name}`,
        `/js/x/../${name}`,
        `/js/%2e/${name}`,
        `/js/x/%2e%2e/${name}`,
        url.toUpperCase(),
        `/Js/${name}`,
        `${url}/`,
        `${url}//`,
      ];
      for (const variant of variants) {
        const res = await send("GET", variant);
        assert.equal(res.status, 403, variant);
        assert.ok(!res.text.includes(marker), variant);
      }
      const head = await send("HEAD", url);
      assert.equal(head.status, 403, `HEAD ${url}`);
    }
  }),
);

test(
  "D4: a double encoded admin script is not served to a refused address",
  withApp(RESTRICTED, async ({ send }) => {
    for (const url of ADMIN_FILES) {
      const name = url.slice("/js/".length);
      const marker = fileMarker(url);
      const dot = name.lastIndexOf(".");
      for (const variant of [
        `/js/%25${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
        `/js/${name.slice(0, dot)}%252e${name.slice(dot + 1)}`,
      ]) {
        const res = await send("GET", variant);
        assert.notEqual(res.status, 200, variant);
        assert.ok(!res.text.includes(marker), variant);
      }
    }
  }),
);

test(
  "D6: an allowed address still gets every admin script",
  withApp(RESTRICTED, async ({ send }) => {
    for (const url of ADMIN_FILES) {
      const res = await send("GET", url, { xff: "203.0.113.4" });
      assert.equal(res.status, 200, url);
      assert.match(res.headers["content-type"], /javascript/, url);
      assert.equal(res.text, fileText(url), url);
    }
  }),
);

test(
  "D5: public scripts next to the admin ones are still served to a refused address",
  withApp(RESTRICTED, async ({ send }) => {
    for (const url of ["/js/contact-handler.js", "/js/gallery-lightbox.js"]) {
      const res = await send("GET", url);
      assert.equal(res.status, 200, url);
      assert.equal(res.text, fileText(url), url);
    }
  }),
);

test("D5: public paths behave as with no list", async () => {
  const statuses = (env) =>
    runWithApp(env, async ({ send }) => {
      const out = [];
      for (const url of PUBLIC_PATHS) out.push((await send("GET", url)).status);
      return out;
    });
  const open = await statuses({});
  const restricted = await statuses(RESTRICTED);
  assert.deepEqual(
    open,
    [200, 302, 200, 200, 200, 404, 404, 200, 200, 200, 200],
  );
  assert.deepEqual(restricted, open);
});

test("G1: guardPaths guards only the listed paths after normalizing", () => {
  const { guardPaths } = require("../middleware/adminAllowList");
  const guard = (req, res, next) => next("guarded");
  const mw = guardPaths(["/js/Admin-Dashboard.js"], guard);
  const run = (reqPath) => {
    let out;
    mw({ path: reqPath }, {}, (arg) => {
      out = arg;
    });
    return out;
  };
  for (const p of [
    "/js/admin-dashboard.js",
    "/js//admin-dashboard.js",
    "//js/admin-dashboard.js",
    "/js/./admin-dashboard.js",
    "/js/x/../admin-dashboard.js",
    "/js/%61dmin-dashboard.js",
    "/js/admin-dashboard%2ejs",
    "/js/%2e/admin-dashboard.js",
    "/JS/ADMIN-DASHBOARD.JS",
    "/js/admin-dashboard.js/",
    "/js/admin-dashboard.js//",
  ]) {
    assert.equal(run(p), "guarded", p);
  }
  for (const p of [
    "/",
    "/js/contact-handler.js",
    "/js/%2561dmin-dashboard.js",
    "/js/admin-dashboard.js.map",
    "/js/admin-dashboard",
  ]) {
    assert.equal(run(p), undefined, p);
  }
});

test("G2: guardPaths calls next on a decode error and keeps the root path", () => {
  const { guardPaths } = require("../middleware/adminAllowList");
  const guard = (req, res, next) => next("guarded");
  const mw = guardPaths(["/"], guard);
  let out = "unset";
  mw({ path: "/js/%E0%A4%A" }, {}, (arg) => {
    out = arg;
  });
  assert.equal(out, undefined);
  out = "unset";
  mw({ path: "/" }, {}, (arg) => {
    out = arg;
  });
  assert.equal(out, "guarded");
});

test("M1: adminAllowList with an empty list calls next without refusing", () => {
  const { adminAllowList } = require("../middleware/adminAllowList");
  let called = false;
  adminAllowList([])({ ip: "198.51.100.9" }, {}, () => {
    called = true;
  });
  assert.equal(called, true);
});

test("M2: adminAllowList reads req.ip per request and passes no address to the view", () => {
  const { adminAllowList } = require("../middleware/adminAllowList");
  const seen = [];
  const mw = adminAllowList(["203.0.113.4"], {
    refuse: (req, res) => seen.push(res.statusCode),
  });
  const res = () => {
    const out = { statusCode: 200, headers: {} };
    out.status = (code) => {
      out.statusCode = code;
      return out;
    };
    out.set = (name, value) => {
      out.headers[name.toLowerCase()] = value;
      return out;
    };
    return out;
  };
  let passed = 0;
  mw({ ip: "::ffff:203.0.113.4" }, res(), () => {
    passed += 1;
  });
  const refused = res();
  mw({ ip: "198.51.100.9" }, refused, () => {
    passed += 1;
  });
  assert.equal(passed, 1);
  assert.deepEqual(seen, [403]);
  assert.equal(refused.headers["cache-control"], "no-store");
  assert.equal(refused.headers["x-robots-tag"], "noindex");
});
