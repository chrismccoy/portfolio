const { parseAllowedIps } = require("../lib/ipRange");

function parseTrustProxy(raw) {
  const value = String(raw ?? "").trim();
  if (!value) return undefined;
  const lower = value.toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  if (/^[+-]?\d+$/.test(value)) return Number(value);
  return value;
}

function isTrustProxySet(value) {
  if (value === undefined || value === false) return false;
  if (typeof value === "number") return value > 0;
  return true;
}

function loadAdminAccess(env) {
  const adminAllowedIps = parseAllowedIps(env.ADMIN_ALLOWED_IPS);
  const explicit = parseTrustProxy(env.TRUST_PROXY);

  if (adminAllowedIps.length && !isTrustProxySet(explicit)) {
    throw new Error(
      "ADMIN_ALLOWED_IPS needs TRUST_PROXY set as well, or every request looks like it came " +
        "from the proxy. Use TRUST_PROXY=1 behind one reverse proxy, and make sure that proxy " +
        "overwrites X-Forwarded-For rather than passing the client's own value through.",
    );
  }

  const fallback = env.NODE_ENV === "production" ? 1 : false;
  return {
    adminAllowedIps,
    trustProxy: explicit === undefined ? fallback : explicit,
  };
}

module.exports = { parseTrustProxy, isTrustProxySet, loadAdminAccess };
