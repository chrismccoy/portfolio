const adminAuth = require("../../services/adminAuth.service");
const { saveSession, regenerateSession } = require("../../lib/session");

function renderLoginPage(req, res) {
  res.render("admin/login");
}

async function handleLogin(req, res) {
  const { username, password } = req.body;

  if (!(await adminAuth.checkLogin(username, password))) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid username or password" });
  }

  try {
    await regenerateSession(req);
    req.session.isLoggedIn = true;
    req.session.credentialsVersion = adminAuth.getCredentialsVersion();
    await saveSession(req.session);
    res.status(200).json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: "Session error." });
  }
}

function handleLogout(req, res) {
  req.session.destroy((err) => {
    if (err) console.error("Failed to destroy session:", err);
    res.redirect("/admin/login");
  });
}

async function updateAdminCredentials(req, res) {
  try {
    const { current_password, new_username, new_password, confirm_password } =
      req.body;

    if (new_password && new_password !== confirm_password) {
      return res.status(400).json({
        success: false,
        message: "New password and confirmation do not match.",
      });
    }

    const result = await adminAuth.changeCredentials({
      currentPassword: current_password || "",
      newUsername: new_username || "",
      newPassword: new_password || "",
    });

    if (!result.success) {
      return res.status(400).json(result);
    }
    req.session.credentialsVersion = result.version;
    await saveSession(req.session);
    res.json({ success: true, username: adminAuth.getUsername() });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Error updating credentials." });
  }
}

module.exports = {
  renderLoginPage,
  handleLogin,
  handleLogout,
  updateAdminCredentials,
};
