require("dotenv").config();

require("./db/database");

const fs = require("fs");
const path = require("path");

const dirsToEnsure = [
  path.join(__dirname, "public/uploads"),
  path.join(__dirname, "private_downloads"),
];

for (const dir of dirsToEnsure) {
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      console.log(`Created directory: ${dir}`);
    } catch (err) {
      console.error(`Failed to create directory ${dir}: ${err.message}`);
      process.exit(1);
    }
  }
}

const express = require("express");
const session = require("express-session");
const FileStore = require("session-file-store")(session);
const config = require("./config/config");
const { loadAdminAccess } = require("./config/adminAccess");
const { adminAllowList, guardPaths } = require("./middleware/adminAllowList");

if (!config.sessionSecret) {
  console.error(
    "SESSION_SECRET is not set. Add a long random value to .env and restart.",
  );
  process.exit(1);
}

let adminAccess;
try {
  adminAccess = loadAdminAccess(process.env);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const ADMIN_ONLY_FILES = [
  "/js/admin-dashboard.js",
  "/js/tag-input.js",
  "/js/markdown-upload.js",
];

const projectRoutes = require("./routes/projects.routes");

const SESSION_MAX_AGE_MS =
  parseInt(process.env.SESSION_MAX_AGE_MS, 10) || 1000 * 60 * 60 * 24;

const app = express();

app.set("trust proxy", adminAccess.trustProxy);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

function refuseAdmin(req, res) {
  const isApi = /^\/admin\/api\//i.test(req.originalUrl || "");
  if (isApi || req.accepts(["html", "json"]) === "json")
    return res.json({ error: "Forbidden" });
  return res.render("admin/forbidden");
}

const adminGuard = adminAllowList(adminAccess.adminAllowedIps, {
  refuse: refuseAdmin,
});

app.use("/admin", adminGuard);

app.use(guardPaths(ADMIN_ONLY_FILES, adminGuard));

app.use(express.static(path.join(__dirname, "public")));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});

app.use(
  session({
    store: new FileStore({
      path: path.join(__dirname, "sessions"),
      logFn: function () {},
    }),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: "auto",
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_MS,
    },
  }),
);

app.use((req, res, next) => {
  res.locals.siteTitle = config.site.siteTitle;
  res.locals.homeURL = config.site.homeURL;
  res.locals.homeText = config.site.homeText;
  res.locals.contactURL = config.site.contactURL;
  res.locals.footerDomain = config.site.footerDomain;
  res.locals.headerNavLabel = config.site.headerNavLabel;
  res.locals.footerRights = config.site.footerRights;
  res.locals.currentYear = new Date().getFullYear();
  res.locals.currentPath = req.path;
  next();
});

const adminRoutes = require("./routes/admin.routes");

app.use("/admin", adminRoutes);

app.use(require("./routes/seo.routes"));

app.use(require("./middleware/maintenance"));

app.use("/contact", require("./routes/contact.routes"));

app.use("/", projectRoutes);

app.use((req, res) => {
  res.status(404).render("404", { siteTitle: config.site.siteTitle });
});

app.use(require("./middleware/errorHandler"));

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Server running on http://localhost:${config.port}`);
    console.log(
      `Admin panel available at http://localhost:${config.port}/admin/login`,
    );
  });
}

module.exports = app;
