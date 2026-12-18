const config = require("../config/config");
const seo = require("../lib/seo");
const projectService = require("../services/project.service");
const categoryService = require("../services/category.service");
const tagService = require("../services/tag.service");

function escapeXml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
}

function robots(req, res) {
  res.type("text/plain");
  if (config.seo.discourage) {
    return res.send("User-agent: *\nDisallow: /\n");
  }
  const sitemapUrl = `${seo.baseUrl(req)}/sitemap.xml`;
  res.send(`User-agent: *\nDisallow: /admin\n\nSitemap: ${sitemapUrl}\n`);
}

function sitemap(req, res) {
  if (config.seo.discourage)
    return res.status(404).type("text/plain").send("Not found");
  const urls = [];
  const add = (path) => urls.push(seo.absoluteUrl(req, path));

  add("/");
  for (const p of projectService.getListedProjects()) add(`/project/${p.id}`);
  for (const c of categoryService.getNonEmptyCategories())
    add(`/category/${c.id}`);
  for (const t of tagService.getListedTags()) add(`/tag/${t.id}`);

  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`).join("\n") +
    "\n</urlset>\n";

  res.type("application/xml").send(body);
}

module.exports = { robots, sitemap };
