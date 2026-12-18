(function () {
  var wraps = document.querySelectorAll("[data-md-upload]");
  if (!wraps.length) return;

  var MAX_BYTES = 3 * 1024 * 1024;
  var NAME_RE = /\.(md|markdown)$/i;

  var modal, modalCard, btnReplace, btnCancel, resolveFn, lastTrigger;

  function buildModal() {
    modal = document.createElement("div");
    modal.className =
      "fixed inset-0 z-50 hidden items-center justify-center bg-black/50 p-4";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "md-upload-modal-title");
    modal.innerHTML =
      '<div data-md-modal-card class="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">' +
      '<h2 id="md-upload-modal-title" class="text-base font-semibold text-slate-900">Replace description?</h2>' +
      '<p class="mt-2 text-sm text-slate-500">This project already has a description. Replace it with the uploaded file?</p>' +
      '<div class="mt-5 flex items-center justify-end gap-3">' +
      '<button type="button" data-md-modal-cancel class="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors">Cancel</button>' +
      '<button type="button" data-md-modal-replace class="px-4 py-2 text-sm font-semibold text-white bg-brand-500 hover:bg-brand-600 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2">Replace</button>' +
      "</div></div>";
    document.body.appendChild(modal);

    modalCard = modal.querySelector("[data-md-modal-card]");
    btnReplace = modal.querySelector("[data-md-modal-replace]");
    btnCancel = modal.querySelector("[data-md-modal-cancel]");

    btnReplace.addEventListener("click", function () {
      close(true);
    });
    btnCancel.addEventListener("click", function () {
      close(false);
    });
    modal.addEventListener("mousedown", function (e) {
      if (e.target === modal) close(false);
    });
    document.addEventListener("keydown", function (e) {
      if (modal.classList.contains("hidden")) return;
      if (e.key === "Escape") close(false);
      if (e.key === "Tab") trapFocus(e);
    });
  }

  function trapFocus(e) {
    var focusables = [btnCancel, btnReplace];
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function confirmReplace(trigger) {
    if (resolveFn) {
      resolveFn(false);
      resolveFn = null;
    }
    lastTrigger = trigger || null;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    btnReplace.focus();
    return new Promise(function (resolve) {
      resolveFn = resolve;
    });
  }

  function close(result) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    if (lastTrigger && lastTrigger.focus) lastTrigger.focus();
    if (resolveFn) {
      resolveFn(result);
      resolveFn = null;
    }
  }

  buildModal();

  wraps.forEach(function (wrap) {
    var btn = wrap.querySelector("[data-md-upload-btn]");
    var input = wrap.querySelector("[data-md-upload-input]");
    var target = wrap.querySelector("[data-md-upload-target]");
    var errorEl = wrap.querySelector("[data-md-upload-error]");
    var clearBtn = wrap.querySelector("[data-md-upload-clear]");
    if (!btn || !input || !target) return;

    function syncClear() {
      if (!clearBtn) return;
      clearBtn.classList.toggle("hidden", !target.value.trim());
    }
    target.addEventListener("input", syncClear);
    syncClear();

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        clearError();
        target.value = "";
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.focus();
      });
    }

    function showError(msg) {
      if (!errorEl) return;
      errorEl.textContent = msg;
      errorEl.classList.remove("hidden");
    }
    function clearError() {
      if (!errorEl) return;
      errorEl.textContent = "";
      errorEl.classList.add("hidden");
    }

    btn.addEventListener("click", function () {
      input.click();
    });

    input.addEventListener("change", function () {
      clearError();
      var file = input.files && input.files[0];
      if (!file) return;

      if (!NAME_RE.test(file.name)) {
        showError("Please choose a .md or .markdown file.");
        input.value = "";
        return;
      }
      if (file.size > MAX_BYTES) {
        showError("File is too large (max 3 MB).");
        input.value = "";
        return;
      }

      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || "");
        var apply = function () {
          target.value = text;
          target.dispatchEvent(new Event("input", { bubbles: true }));
          input.value = "";
        };
        if (target.value.trim()) {
          confirmReplace(btn).then(function (ok) {
            if (ok) apply();
            else input.value = "";
          });
        } else {
          apply();
        }
      };
      reader.onerror = function () {
        showError("Could not read that file.");
        input.value = "";
      };
      reader.readAsText(file);
    });
  });
})();
