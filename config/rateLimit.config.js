const FIFTEEN_MINUTES_IN_MS = 15 * 60 * 1000;

function envPositiveInt(name, fallback) {
  const raw = (process.env[name] || "").trim();
  if (!/^\d+$/.test(raw)) return fallback;
  const n = parseInt(raw, 10);
  return n >= 1 ? n : fallback;
}

const authLimiterConfig = {
  windowMs: envPositiveInt("AUTH_RATE_LIMIT_WINDOW_MS", FIFTEEN_MINUTES_IN_MS),

  max: envPositiveInt("AUTH_RATE_LIMIT_MAX", 5),

  message: {
    success: false,
    message: "Too many login attempts. Please try again later.",
  },

  statusCode: 429,
};

const contactLimiterConfig = {
  windowMs: envPositiveInt(
    "CONTACT_RATE_LIMIT_WINDOW_MS",
    FIFTEEN_MINUTES_IN_MS,
  ),

  max: envPositiveInt("CONTACT_RATE_LIMIT_MAX", 5),

  message: {
    success: false,
    message: "Too many messages sent. Please try again later.",
  },

  statusCode: 429,
};

module.exports = {
  authLimiterConfig,
  contactLimiterConfig,
};
