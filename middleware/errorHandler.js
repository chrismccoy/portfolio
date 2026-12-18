const multer = require("multer");
const { removeUploadedFiles } = require("./upload");

function wantsJson(req) {
  const url = req.originalUrl || "";
  if (url.startsWith("/admin/api/") || url.startsWith("/contact/send"))
    return true;
  if (url.startsWith("/admin/login")) return true;
  return req.accepts(["html", "json"]) === "json";
}

function errorHandler(err, req, res, next) {
  removeUploadedFiles(req);
  if (res.headersSent) return next(err);

  let status =
    err instanceof multer.MulterError
      ? 400
      : err.status || err.statusCode || 500;
  if (status < 400 || status > 599) status = 500;
  const message =
    status < 500 ? err.message : "Something went wrong. Please try again.";
  if (status >= 500) console.error(err);

  if (wantsJson(req)) {
    res.status(status).json({ success: false, message });
  } else {
    res.status(status).type("text/plain").send(message);
  }
}

module.exports = errorHandler;
