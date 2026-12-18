const config = require("../../config/config");
const projectService = require("../../services/project.service");
const categoryService = require("../../services/category.service");
const tagService = require("../../services/tag.service");
const projectImageService = require("../../services/projectImage.service");
const seo = require("../../lib/seo");
const { paginate } = require("../../lib/paginate");
const { renderMarkdown, markdownToText } = require("../../lib/markdown");

function renderNotFound(res) {
  res.status(404).render("404", { siteTitle: config.site.siteTitle });
}

function renderProjectGrid(req, res, opts) {
  const {
    total,
    fetchPage,
    basePath,
    activeCategory,
    showCategoryFilter,
    heroOverride,
  } = opts;
  const itemsPerPage = config.itemsPerPage;

  const page = paginate({
    total,
    perPage: itemsPerPage,
    page: req.params.page,
  });

  if (page.outOfRange) {
    const lastValidPageUrl =
      page.totalPages <= 1
        ? basePath || "/"
        : `${basePath}/page/${page.totalPages}/`;
    return res.redirect(lastValidPageUrl);
  }

  const paginatedProjects = fetchPage(itemsPerPage, page.startIndex);

  const tagMap = tagService.getTagsForProjects(
    paginatedProjects.map((p) => p.id),
  );
  paginatedProjects.forEach((p) => {
    p.tags = tagMap[p.id] || [];
  });

  const categoryFilterEnabled = config.site.categoryFilterEnabled;

  const pageSeo = seo.buildSeo({
    req,
    path: req.originalUrl.split("?")[0],
    title: opts.seoTitle,
    description: opts.seoDescription,
    type: "website",
    breadcrumbs: opts.breadcrumbs,
    noindex: !opts.isArchive && !!activeCategory,
  });

  res.render("projects/index", {
    seo: pageSeo,
    breadcrumbs: opts.breadcrumbs || [],
    projects: paginatedProjects,
    siteTitle: config.site.siteTitle,
    homeURL: config.site.homeURL,
    homeText: config.site.homeText,
    contactURL: config.site.contactURL,
    footerDomain: config.site.footerDomain,
    heroIcon: heroOverride?.heroIcon ?? "",
    heroBadge: heroOverride?.heroBadge ?? config.site.heroBadge,
    heroHeadingIcon: heroOverride?.heroHeadingIcon ?? "",
    heroHeading: heroOverride?.heroHeading ?? config.site.heroHeading,
    heroHighlight: heroOverride?.heroHighlight ?? config.site.heroHighlight,
    heroSubtitle: heroOverride?.heroSubtitle ?? config.site.heroSubtitle,
    defaultThumbnail: config.site.defaultThumbnail,
    categoryFilterEnabled,
    showCategoryFilter: showCategoryFilter && categoryFilterEnabled,
    filterCategories:
      showCategoryFilter && categoryFilterEnabled
        ? categoryService.getNonEmptyCategories()
        : [],
    activeCategory,
    isArchive: opts.isArchive || false,
    basePath,
    pagination: {
      currentPage: page.currentPage,
      totalPages: page.totalPages,
      hasPreviousPage: page.hasPreviousPage,
      hasNextPage: page.hasNextPage,
    },
  });
}

function renderProjectsPage(req, res) {
  const categoryId = req.params.categoryId;
  const isArchive = !!categoryId && !req.path.startsWith("/browse");

  let activeCategory = null;
  if (categoryId) {
    activeCategory = categoryService.getCategoryById(categoryId);
    if (!activeCategory) return renderNotFound(res);
  }

  const basePath = !categoryId
    ? ""
    : isArchive
      ? `/category/${categoryId}`
      : `/browse/${categoryId}`;

  return renderProjectGrid(req, res, {
    total: projectService.countListedProjects(categoryId),
    fetchPage: (limit, offset) =>
      projectService.getListedProjectsPage(categoryId, limit, offset),
    basePath,
    isArchive,
    activeCategory,
    showCategoryFilter: true,
    seoTitle: activeCategory ? activeCategory.name : config.site.siteTitle,
    seoDescription: activeCategory
      ? `Projects in ${activeCategory.name}.`
      : config.seo.defaultDescription,
    breadcrumbs:
      isArchive && activeCategory
        ? [
            { name: "Home", url: "/" },
            {
              name: activeCategory.name,
              url: `/category/${activeCategory.id}`,
            },
          ]
        : undefined,
    heroOverride:
      isArchive && activeCategory
        ? {
            heroIcon:
              '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>',
            heroBadge: activeCategory.name,
            heroHeadingIcon:
              '<svg width="0.85em" height="0.85em" class="inline-block align-middle" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z"/></svg>',
            heroHeading: "",
            heroHighlight: activeCategory.name,
            heroSubtitle: `Projects in "${activeCategory.name}".`,
          }
        : undefined,
  });
}

function renderTagPage(req, res) {
  const tag = tagService.getTagBySlug(req.params.tagSlug);
  if (!tag) return renderNotFound(res);

  return renderProjectGrid(req, res, {
    total: tagService.countProjectsByTag(tag.id),
    fetchPage: (limit, offset) =>
      tagService.getProjectsByTagPage(tag.id, limit, offset),
    basePath: `/tag/${tag.id}`,
    activeCategory: null,
    showCategoryFilter: false,
    seoTitle: `#${tag.name}`,
    seoDescription: `Projects tagged ${tag.name}.`,
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: `#${tag.name}`, url: `/tag/${tag.id}` },
    ],
    heroOverride: {
      heroBadge: `#${tag.name}`,
      heroHeading: "#",
      heroHighlight: tag.name,
      heroSubtitle: `Projects tagged "${tag.name}".`,
    },
  });
}

function renderProjectPage(req, res) {
  const { projectId } = req.params;

  const project = projectService.getProjectById(projectId);

  if (!project) {
    return renderNotFound(res);
  }

  const category = project.category_id
    ? categoryService.getCategoryById(project.category_id)
    : null;

  const crumbs = [{ name: "Home", url: "/" }];
  if (category)
    crumbs.push({ name: category.name, url: `/category/${category.id}` });
  crumbs.push({ name: project.name, url: `/project/${project.id}` });

  res.render("projects/project", {
    project,
    descriptionHtml: renderMarkdown(project.description),
    seo: seo.buildSeo({
      req,
      path: `/project/${project.id}`,
      title: project.name,
      description: markdownToText(project.description) || project.text,
      image: project.image,
      type: "article",
      project: project,
      breadcrumbs: crumbs,
      noindex: !!project.noindex,
    }),
    breadcrumbs: crumbs,
    siteTitle: config.site.siteTitle,
    homeURL: config.site.homeURL,
    homeText: config.site.homeText,
    footerDomain: config.site.footerDomain,
    category,
    tags: tagService.getTagsForProject(project.id),
    images: projectImageService.getImagesForProject(project.id),
  });
}

module.exports = {
  renderProjectsPage,
  renderTagPage,
  renderProjectPage,
};
