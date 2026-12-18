const fs = require("fs");
const multer = require("multer");
const path = require("path");

const IMAGE_TYPES = {
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".avif": ["image/avif"],
};

const IMAGE_FIELDS = new Set(["image", "gallery"]);

function freeName(dir, name) {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = name;
  for (let n = 1; fs.existsSync(path.join(dir, candidate)); n += 1) {
    candidate = `${stem}-${n}${ext}`;
  }
  return candidate;
}

const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === "image" || file.fieldname === "gallery") {
      cb(null, path.join(__dirname, "../public/uploads"));
    } else if (file.fieldname === "projectfile") {
      cb(null, path.join(__dirname, "../private_downloads"));
    }
  },
  filename: (_req, file, cb) => {
    if (file.fieldname === "image") {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(
        null,
        `project-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`,
      );
    } else if (file.fieldname === "gallery") {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(
        null,
        `gallery-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`,
      );
    } else {
      const dir = path.join(__dirname, "../private_downloads");
      cb(null, freeName(dir, path.basename(file.originalname)));
    }
  },
});

const fileFilter = (_req, file, cb) => {
  if (IMAGE_FIELDS.has(file.fieldname)) {
    const allowed = IMAGE_TYPES[path.extname(file.originalname).toLowerCase()];
    if (allowed && allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error(
        "Images and gallery screenshots must be PNG, JPEG, GIF, WebP or AVIF files.",
      );
      err.status = 400;
      cb(err);
    }
  } else {
    cb(null, true);
  }
};

const MAX_UPLOAD_BYTES =
  parseInt(process.env.UPLOAD_MAX_BYTES, 10) || 500 * 1024 * 1024;

const MAX_IMAGE_BYTES =
  parseInt(process.env.IMAGE_UPLOAD_MAX_BYTES, 10) || 20 * 1024 * 1024;

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter,
});

function uploadedFiles(req) {
  const files = req.files;
  if (!files) return req.file ? [req.file] : [];
  return Array.isArray(files) ? files : Object.values(files).flat();
}

function removeUploadedFiles(req, except = []) {
  const keep = new Set(except.map((f) => f.path));
  for (const file of uploadedFiles(req)) {
    if (!file.path || keep.has(file.path)) continue;
    fs.rm(file.path, { force: true }, (err) => {
      if (err) console.error("Failed to remove upload:", err);
    });
  }
}

function formatBytes(bytes) {
  const mb = 1024 * 1024;
  return bytes >= mb
    ? `${Math.floor(bytes / mb)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

function limitImageSize(req, res, next) {
  const tooBig = uploadedFiles(req).some(
    (f) => IMAGE_FIELDS.has(f.fieldname) && f.size > MAX_IMAGE_BYTES,
  );
  if (!tooBig) return next();
  removeUploadedFiles(req);
  res.status(400).json({
    success: false,
    message: `Images must be ${formatBytes(MAX_IMAGE_BYTES)} or smaller.`,
  });
}

function uploadFields(spec) {
  return [upload.fields(spec), limitImageSize];
}

function isAllowedImageName(name) {
  return Object.prototype.hasOwnProperty.call(
    IMAGE_TYPES,
    path.extname(name).toLowerCase(),
  );
}

module.exports = {
  uploadFields,
  removeUploadedFiles,
  isAllowedImageName,
  freeName,
};
