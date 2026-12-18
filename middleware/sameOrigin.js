const config = require("../config/config");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostOf(value) {
  if (!value) return "";
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return "";
  }
}

function allowedHosts(req) {
  const hosts = new Set();
  const host = (req.get("host") || "").toLowerCase();
  if (host) hosts.add(host);
  const trust = req.app.get("trust proxy fn");
  const forwarded = req.get("x-forwarded-host");
  if (forwarded && trust && trust(req.socket.remoteAddress, 0)) {
    hosts.add(forwarded.split(",")[0].trim().toLowerCase());
  }
  const configured = hostOf(config.seo.baseUrl);
  if (configured) hosts.add(configured);
  return hosts;
}

function requireSameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const source = hostOf(req.get("origin")) || hostOf(req.get("referer"));
  if (source && allowedHosts(req).has(source)) return next();
  res.status(403).json({
    success: false,
    message:
      "This request did not come from the admin panel. Reload the page and try again.",
  });
}

module.exports = requireSameOrigin;
