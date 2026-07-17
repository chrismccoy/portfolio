const config = require("../config/config");
const { isAuthenticated } = require("./auth");

const RETRY_AFTER_SECONDS = (() => {
  const n = parseInt(process.env.MAINTENANCE_RETRY_AFTER_SECONDS, 10);
  return Number.isNaN(n) || n < 0 ? 3600 : n;
})();

function maintenance(req, res, next) {
  if (req.path.startsWith("/admin")) return next();

  if (!config.site.maintenanceEnabled) return next();

  if (isAuthenticated(req)) return next();

  res.status(503);
  res.set("Retry-After", String(RETRY_AFTER_SECONDS));
  return res.render("maintenance", {
    siteTitle: config.site.siteTitle,
    eyebrow: config.site.maintenanceEyebrow,
    heading: config.site.maintenanceHeading,
    message: config.site.maintenanceMessage,
  });
}

module.exports = maintenance;
