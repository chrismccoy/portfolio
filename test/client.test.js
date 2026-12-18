const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");

const JS_DIR = path.join(__dirname, "..", "public", "js");

function load(html, script, opts = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (e) => {
    if (!/Not implemented: navigation/.test(e.message)) errors.push(e);
  });
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
    url: "http://localhost/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  window.Element.prototype.scrollIntoView = function () {};
  if (opts.fetch) window.fetch = opts.fetch;
  window.eval(fs.readFileSync(path.join(JS_DIR, script), "utf8"));
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
  return { window, document: window.document, errors };
}

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function fetchStub(status, body, type = "application/json") {
  const stub = async (url, init) => {
    stub.calls.push({ url, init });
    return new Response(body, { status, headers: { "content-type": type } });
  };
  stub.calls = [];
  return stub;
}

const TAG_HTML = `
  <form><div data-tag-input-wrap>
    <div data-tag-chips></div>
    <input data-tag-input />
    <input type="hidden" name="tags" value="" />
  </div></form>`;

function addTag(page, value) {
  const input = page.document.querySelector("[data-tag-input]");
  input.value = value;
  input.dispatchEvent(
    new page.window.KeyboardEvent("keydown", { key: "Enter" }),
  );
}

test("pasting comma-separated tags adds one chip per tag", () => {
  const page = load(TAG_HTML, "tag-input.js");
  addTag(page, "web, tailwind");
  const chips = page.document.querySelectorAll("[data-tag-chips] > span");
  assert.equal(chips.length, 2);
  assert.equal(
    page.document.querySelector('input[name="tags"]').value,
    "web, tailwind",
  );
});

test("a tag that differs only in case is not added twice", () => {
  const page = load(TAG_HTML, "tag-input.js");
  addTag(page, "React");
  addTag(page, "react");
  assert.equal(
    page.document.querySelectorAll("[data-tag-chips] > span").length,
    1,
  );
});

const CONTACT_HTML = `
  <form id="contact-form">
    <input id="name" /><p id="error-name" class="hidden"></p>
    <input id="email" /><p id="error-email" class="hidden"></p>
    <textarea id="message"></textarea><p id="error-message" class="hidden"></p>
    <button id="contact-submit">Send</button>
  </form>
  <div id="notice-container"></div>`;

function submitContact(page, values) {
  for (const [id, value] of Object.entries(values)) {
    page.document.getElementById(id).value = value;
  }
  page.document
    .getElementById("contact-form")
    .dispatchEvent(new page.window.Event("submit", { cancelable: true }));
}

test("the contact script defines no page globals", () => {
  const page = load(CONTACT_HTML, "contact-handler.js");
  assert.equal(page.window.eval("typeof esc"), "undefined");
  assert.equal(page.window.eval("typeof noticeHtml"), "undefined");
  assert.equal(page.window.eval("typeof EMAIL_RE"), "undefined");
});

test("an HTML error page from the server shows a readable message", async () => {
  const page = load(CONTACT_HTML, "contact-handler.js", {
    fetch: fetchStub(
      500,
      "<!DOCTYPE html><h1>Internal Server Error</h1>",
      "text/html",
    ),
  });
  submitContact(page, { name: "Ann", email: "ann@example.com", message: "Hi" });
  await wait();
  const notice = page.document.getElementById("notice-container").textContent;
  assert.match(notice, /could not be sent/i);
  assert.equal(/Unexpected token|JSON/.test(notice), false);
});

test("a name over the server's length limit is caught before sending", async () => {
  const fetch = fetchStub(200, "{}");
  const page = load(CONTACT_HTML, "contact-handler.js", { fetch });
  submitContact(page, {
    name: "x".repeat(101),
    email: "ann@example.com",
    message: "Hi",
  });
  await wait();
  assert.equal(fetch.calls.length, 0);
  assert.equal(
    page.document.getElementById("error-name").classList.contains("hidden"),
    false,
  );
});

test("a contact form without a notice area does not crash", async () => {
  const html = CONTACT_HTML.replace('<div id="notice-container"></div>', "");
  const page = load(html, "contact-handler.js", {
    fetch: fetchStub(200, "{}"),
  });
  submitContact(page, { name: "Ann", email: "ann@example.com", message: "Hi" });
  await wait();
  assert.deepEqual(page.errors, []);
});

const DASH_HTML = `
  <div id="projects-view-container"><div id="projects-table-container"><table>
    <tbody id="projects-table-body" data-reorder-enabled="true" data-start-index="0">
      <tr draggable="true" data-id="a"><td>A</td><td><button class="delete-btn">Delete</button></td></tr>
      <tr draggable="true" data-id="b"><td>B</td><td></td></tr>
      <tr draggable="true" data-id="c"><td>C</td><td></td></tr>
    </tbody></table></div></div>
  <p id="empty-state-message" class="hidden"></p>
  <div id="toast-notification" class="hidden"><span id="toast-message"></span></div>`;

function drag(page, target, type, props = {}) {
  const event = new page.window.Event(type, {
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, "dataTransfer", {
    value: { effectAllowed: "", dropEffect: props.dropEffect || "move" },
  });
  Object.defineProperty(event, "clientY", { value: props.clientY || 0 });
  target.dispatchEvent(event);
}

const rowOrder = (page) =>
  [...page.document.querySelectorAll("tr[data-id]")].map((r) => r.dataset.id);

test("a cancelled drag puts the row back and saves nothing", async () => {
  const fetch = fetchStub(200, '{"success":true}');
  const page = load(DASH_HTML, "admin-dashboard.js", { fetch });
  const body = page.document.getElementById("projects-table-body");
  const rowA = page.document.querySelector('tr[data-id="a"]');
  drag(page, rowA, "dragstart");
  drag(page, body, "dragover", { clientY: 9999 });
  drag(page, rowA, "dragend", { dropEffect: "none" });
  await wait();
  assert.deepEqual(rowOrder(page), ["a", "b", "c"]);
  assert.equal(fetch.calls.length, 0);
});

test("a drop that leaves the order unchanged saves nothing", async () => {
  const fetch = fetchStub(200, '{"success":true}');
  const page = load(DASH_HTML, "admin-dashboard.js", { fetch });
  const rowA = page.document.querySelector('tr[data-id="a"]');
  drag(page, rowA, "dragstart");
  drag(page, rowA, "drop");
  drag(page, rowA, "dragend");
  await wait();
  assert.equal(fetch.calls.length, 0);
});

test("a completed drag that moves a row saves the new order", async () => {
  const fetch = fetchStub(200, '{"success":true}');
  const page = load(DASH_HTML, "admin-dashboard.js", { fetch });
  const body = page.document.getElementById("projects-table-body");
  const rowA = page.document.querySelector('tr[data-id="a"]');
  drag(page, rowA, "dragstart");
  drag(page, body, "dragover", { clientY: 9999 });
  drag(page, body, "drop");
  drag(page, rowA, "dragend");
  await wait();
  assert.deepEqual(rowOrder(page), ["b", "c", "a"]);
  assert.equal(fetch.calls.length, 1);
  assert.deepEqual(JSON.parse(fetch.calls[0].init.body).order, ["b", "c", "a"]);
});

test("an expired session on delete says so instead of reporting a network error", async () => {
  const fetch = fetchStub(
    401,
    '{"success":false,"message":"Your session has expired."}',
  );
  const page = load(DASH_HTML, "admin-dashboard.js", { fetch });
  page.document.querySelector(".delete-btn").click();
  page.document.querySelector(".confirm-delete-btn").click();
  await wait();
  const toast = page.document.getElementById("toast-message").textContent;
  assert.match(toast, /session/i);
});

const GALLERY_HTML = `
  <div data-gallery>
    <div data-gallery-item data-src="/g/1.png"><img src='/g/1-thumb.png" onerror="window.pwned=1' /></div>
    <div data-gallery-item data-src="/g/2.png"><img src="/g/2-thumb.png" /></div>
  </div>`;

test("thumbnail paths are not parsed as markup", () => {
  const page = load(GALLERY_HTML, "gallery-lightbox.js");
  const strip = page.document.querySelector("[data-lb-strip]");
  assert.equal(strip.querySelector("[onerror]"), null);
  assert.equal(page.window.pwned, undefined);
});

test("closing the lightbox cancels a pending image change", async () => {
  const page = load(GALLERY_HTML, "gallery-lightbox.js");
  const items = page.document.querySelectorAll("[data-gallery-item]");
  items[0].click();
  page.document.querySelector("[data-lb-next]").click();
  page.document.dispatchEvent(
    new page.window.KeyboardEvent("keydown", { key: "Escape" }),
  );
  await wait(250);
  const img = page.document.querySelector("[data-lb-img]");
  assert.equal(img.getAttribute("src"), "");
});

test("gallery items open from the keyboard", () => {
  const page = load(GALLERY_HTML, "gallery-lightbox.js");
  const item = page.document.querySelector("[data-gallery-item]");
  assert.equal(item.getAttribute("tabindex"), "0");
  item.dispatchEvent(
    new page.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  const lb = page.document.querySelector('[role="dialog"]');
  assert.equal(lb.classList.contains("hidden"), false);
});

test("the lightbox takes focus when it opens and gives it back when it closes", () => {
  const page = load(GALLERY_HTML, "gallery-lightbox.js");
  const item = page.document.querySelector("[data-gallery-item]");
  item.focus();
  item.click();
  const lb = page.document.querySelector('[role="dialog"]');
  assert.ok(
    lb.contains(page.document.activeElement),
    "focus must move into the dialog",
  );
  page.document.dispatchEvent(
    new page.window.KeyboardEvent("keydown", { key: "Escape" }),
  );
  assert.equal(page.document.activeElement, item);
});

const MD_HTML = `
  <div data-md-upload>
    <button type="button" data-md-upload-btn>Upload</button>
    <input type="file" data-md-upload-input />
    <textarea data-md-upload-target>old text</textarea>
    <p data-md-upload-error class="hidden"></p>
  </div>`;

test("a second upload while a confirmation is open settles the first one as cancelled", async () => {
  const page = load(MD_HTML, "markdown-upload.js");
  const { window, document } = page;
  const input = document.querySelector("[data-md-upload-input]");
  let files = [];
  const resets = [];
  Object.defineProperty(input, "files", { get: () => files });
  Object.defineProperty(input, "value", {
    get: () => "",
    set: (v) => resets.push(v),
  });

  files = [new window.File(["# first"], "first.md", { type: "text/markdown" })];
  input.dispatchEvent(new window.Event("change"));
  await wait(50);
  files = [
    new window.File(["# second"], "second.md", { type: "text/markdown" }),
  ];
  input.dispatchEvent(new window.Event("change"));
  await wait(50);

  assert.ok(
    resets.includes(""),
    "the first confirmation must settle and reset its input",
  );
  document.querySelector("[data-md-modal-replace]").click();
  await wait();
  assert.equal(
    document.querySelector("[data-md-upload-target]").value,
    "# second",
  );
});
