const { Marked } = require("marked");
const sanitizeHtml = require("sanitize-html");

const marked = new Marked({
  gfm: true,
  breaks: true,
});

const SANITIZE_OPTIONS = {
  allowedTags: [
    "p",
    "br",
    "hr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "strong",
    "b",
    "em",
    "i",
    "del",
    "ins",
    "mark",
    "sub",
    "sup",
    "ul",
    "ol",
    "li",
    "blockquote",
    "pre",
    "code",
    "a",
    "img",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title"],
    th: ["align"],
    td: ["align"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https"] },
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", {
      rel: "noopener noreferrer",
      target: "_blank",
    }),
  },
};

function renderMarkdown(text) {
  if (!text || !String(text).trim()) return "";
  return sanitizeHtml(marked.parse(String(text)), SANITIZE_OPTIONS);
}

function markdownToText(text) {
  if (!text || !String(text).trim()) return "";
  const html = marked.parse(String(text));
  const stripped = sanitizeHtml(html, {
    allowedTags: [],
    allowedAttributes: {},
  });
  return stripped.replace(/\s+/g, " ").trim();
}

module.exports = { renderMarkdown, markdownToText };
