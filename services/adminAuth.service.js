const crypto = require("crypto");
const { promisify } = require("util");
const settings = require("./settings.service");
const config = require("../config/config");

const scrypt = promisify(crypto.scrypt);

const SCRYPT_KEYLEN = 64;

async function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(plain), salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(plain, stored) {
  if (typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;

  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  if (salt.length === 0 || expected.length !== SCRYPT_KEYLEN) return false;

  const actual = await scrypt(String(plain), salt, SCRYPT_KEYLEN);
  return crypto.timingSafeEqual(actual, expected);
}

function safeEqualStr(a, b) {
  const da = crypto.createHash("sha256").update(String(a)).digest();
  const db = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(da, db);
}

function getUsername() {
  return settings.getString("admin_username", config.admin.username || "");
}

function hasStoredPassword() {
  return settings.getRaw("admin_password_hash") !== undefined;
}

function getCredentialsVersion() {
  return settings.getInt("admin_credentials_version", 0);
}

async function checkLogin(username, password) {
  const user = typeof username === "string" ? username : "";
  const pass = typeof password === "string" ? password : "";
  const expectedUser = getUsername();
  const userOk = safeEqualStr(user, expectedUser);

  let passOk;
  let configured = expectedUser.length > 0;
  const storedHash = settings.getRaw("admin_password_hash");
  if (storedHash !== undefined) {
    passOk = await verifyPassword(pass, storedHash);
  } else {
    const envPassword = config.admin.password || "";
    passOk = safeEqualStr(pass, envPassword);
    configured = configured && envPassword.length > 0;
  }

  return configured && userOk && passOk;
}

async function changeCredentials({
  currentPassword,
  newUsername,
  newPassword,
}) {
  if (!(await checkLogin(getUsername(), currentPassword))) {
    return { success: false, message: "Current password is incorrect." };
  }

  const isText = (v) => v === undefined || v === null || typeof v === "string";
  if (!isText(newUsername) || !isText(newPassword)) {
    return { success: false, message: "Username and password must be text." };
  }

  const trimmedUser = (newUsername || "").trim();
  const wantsUser = trimmedUser.length > 0;
  const wantsPass = (newPassword || "").length > 0;

  if (!wantsUser && !wantsPass) {
    return { success: false, message: "Nothing to change." };
  }
  if (wantsPass && newPassword.length < 8) {
    return {
      success: false,
      message: "New password must be at least 8 characters.",
    };
  }

  const version = getCredentialsVersion() + 1;
  const updates = { admin_credentials_version: version };
  if (wantsUser) updates.admin_username = trimmedUser;
  if (wantsPass) updates.admin_password_hash = await hashPassword(newPassword);
  settings.setMany(updates);

  return { success: true, version };
}

module.exports = {
  hashPassword,
  verifyPassword,
  getUsername,
  hasStoredPassword,
  checkLogin,
  changeCredentials,
  getCredentialsVersion,
};
