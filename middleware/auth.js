const adminAuth = require("../services/adminAuth.service");

function isAuthenticated(req) {
  const s = req.session;
  return Boolean(
    s &&
      s.isLoggedIn &&
      s.credentialsVersion === adminAuth.getCredentialsVersion(),
  );
}

function requireAuth(req, res, next) {
  if (isAuthenticated(req)) return next();
  if ((req.originalUrl || "").startsWith("/admin/api/")) {
    return res.status(401).json({
      success: false,
      message: "Your session has expired. Please log in again.",
    });
  }
  return res.redirect("/admin/login");
}

module.exports = requireAuth;
module.exports.isAuthenticated = isAuthenticated;
