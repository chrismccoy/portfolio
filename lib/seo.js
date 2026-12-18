const config = require("../config/config");

const HOST_RE =
  /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;

function baseUrl(req) {
  const configured = config.seo.baseUrl;
  if (configured) return configured;
  const host = req.get("host") || "";
  if (!HOST_RE.test(host)) return "";
  return `${req.protocol}://${host}`;
}

function absoluteUrl(req, pathOrUrl) {
  if (!pathOrUrl) return "";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const base = baseUrl(req);
  return `${base}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

function truncate(text, max = 160) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  return (
    clean
      .slice(0, max - 1)
      .replace(/\s+\S*$/, "")
      .trim() + "…"
  );
}

function buildSeo({
  req,
  path,
  title,
  description,
  image,
  type = "website",
  project,
  breadcrumbs,
  noindex = false,
}) {
  const siteName = config.site.siteTitle;
  const resolvedTitle = title || siteName;

  const resolvedDescription = truncate(
    description || config.seo.defaultDescription || "",
  );

  const canonical = absoluteUrl(req, path);

  const rawImage =
    image || config.seo.ogImage || config.site.defaultThumbnail || "";
  const ogImage = rawImage ? absoluteUrl(req, rawImage) : "";

  const robots =
    noindex || config.seo.discourage ? "noindex,nofollow" : "index,follow";

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: siteName,
      url: baseUrl(req),
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: siteName,
      url: baseUrl(req),
      ...(ogImage ? { logo: ogImage } : {}),
    },
  ];

  if (project) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: project.name,
      ...(ogImage ? { image: ogImage } : {}),
      description: resolvedDescription,
      url: canonical,
    });
  }

  if (breadcrumbs && breadcrumbs.length) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: c.name,
        item: absoluteUrl(req, c.url),
      })),
    });
  }

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    canonical,
    ogImage,
    type,
    siteName,
    robots,
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      site: config.seo.twitterHandle,
    },
    jsonLd,
  };
}

module.exports = { baseUrl, absoluteUrl, truncate, buildSeo };
