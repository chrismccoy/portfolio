const rateLimit = require("express-rate-limit");

const {
  authLimiterConfig,
  contactLimiterConfig,
} = require("../config/rateLimit.config.js");

const authLimiter = rateLimit({
  ...authLimiterConfig,

  skipSuccessfulRequests: true,

  standardHeaders: true,
  legacyHeaders: false,
});

const contactLimiter = rateLimit({
  ...contactLimiterConfig,
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { authLimiter, contactLimiter };
