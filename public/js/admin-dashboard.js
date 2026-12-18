document.addEventListener("DOMContentLoaded", () => {
  const tableBody = document.getElementById("projects-table-body");
  const projectsViewContainer = document.getElementById(
    "projects-view-container",
  );
  const emptyStateMessage = document.getElementById("empty-state-message");
  const projectsTableContainer = document.getElementById(
    "projects-table-container",
  );

  const toast = document.getElementById("toast-notification");
  const toastMessage = document.getElementById("toast-message");

  let toastTimer;
  const TOAST_TIMEOUT_MS = 4000;

  const actionButtonsHTML = `
    <div class="flex items-center gap-2">
      <button
        type="button"
        class="edit-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-600 bg-brand-50 hover:bg-brand-100 rounded-md transition-colors duration-150"
      >
        Edit
      </button>
      <button
        type="button"
        class="delete-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors duration-150"
      >
        Delete
      </button>
    </div>
  `;

  const checkTableEmptyState = () => {
    if (!tableBody) return;
    const hasRows = tableBody.querySelectorAll("tr").length > 0;
    projectsViewContainer?.classList.toggle("hidden", !hasRows);
    emptyStateMessage?.classList.toggle("hidden", hasRows);
    projectsTableContainer?.classList.toggle("hidden", !hasRows);
  };

  const showToast = (message, type = "error") => {
    if (!toast || !toastMessage) return;
    clearTimeout(toastTimer);
    toastMessage.textContent = message;
    toast.classList.remove("bg-yellow-300", "bg-red-400");
    toast.classList.add(type === "success" ? "bg-yellow-300" : "bg-red-400");
    toast.classList.remove("hidden");
    toastTimer = setTimeout(
      () => toast.classList.add("hidden"),
      TOAST_TIMEOUT_MS,
    );
  };

  async function handleTableClick(event) {
    const { target } = event;
    const projectRow = target.closest("tr");
    if (!projectRow) return;

    const projectId = projectRow.dataset.id;
    const actionCell = target.closest("td");
    if (!actionCell) return;

    if (target.matches(".edit-btn")) {
      window.location.href = `/admin/projects/${projectId}/edit`;
    } else if (target.matches(".delete-btn")) {
      actionCell.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="text-xs text-slate-600 font-medium">Are you sure?</span>
          <button
            type="button"
            class="confirm-delete-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors duration-150"
          >
            Yes
          </button>
          <button
            type="button"
            class="cancel-delete-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors duration-150"
          >
            No
          </button>
        </div>`;
    } else if (target.matches(".cancel-delete-btn")) {
      actionCell.innerHTML = actionButtonsHTML;
    } else if (target.matches(".confirm-delete-btn")) {
      try {
        const response = await fetch(`/admin/api/projects/${projectId}`, {
          method: "DELETE",
        });
        const result = await readResult(response);
        if (result.success) {
          projectRow.remove();
          showToast("Project deleted successfully.", "success");
          checkTableEmptyState();
        } else {
          showToast(result.message);
        }
      } catch (error) {
        showToast("An unexpected network error occurred.");
      }
    }
  }

  async function readResult(response) {
    try {
      return await response.json();
    } catch {
      return {
        success: false,
        message:
          response.status === 401
            ? "Your session has expired. Please log in again."
            : `The server answered with an error (${response.status}).`,
      };
    }
  }

  tableBody?.addEventListener("click", handleTableClick);

  let draggedRow = null;
  let orderBeforeDrag = [];
  let droppedOnTable = false;

  const currentOrder = () =>
    [...tableBody.querySelectorAll("tr[data-id]")].map((row) => row.dataset.id);

  const getRowAfterCursor = (y) => {
    const rows = [
      ...tableBody.querySelectorAll("tr[draggable]:not(.is-dragging)"),
    ];
    return rows.reduce(
      (closest, row) => {
        const box = row.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          return { offset, element: row };
        }
        return closest;
      },
      { offset: Number.NEGATIVE_INFINITY, element: null },
    ).element;
  };

  const reorderEnabled = () => tableBody?.dataset.reorderEnabled !== "false";

  const persistOrder = async () => {
    if (!reorderEnabled()) return;
    const order = currentOrder();
    const startIndex = parseInt(tableBody.dataset.startIndex, 10) || 0;
    try {
      const response = await fetch("/admin/api/projects/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order, startIndex }),
      });
      const result = await readResult(response);
      if (result.success) {
        showToast("Order saved.", "success");
      } else {
        showToast(result.message || "Could not save order.");
      }
    } catch (error) {
      showToast("An unexpected network error occurred.");
    }
  };

  tableBody?.addEventListener("dragstart", (event) => {
    if (!reorderEnabled()) return;
    const row = event.target.closest("tr[draggable]");
    if (!row) return;
    draggedRow = row;
    orderBeforeDrag = currentOrder();
    droppedOnTable = false;
    row.classList.add("is-dragging", "opacity-50");
    event.dataTransfer.effectAllowed = "move";
  });

  tableBody?.addEventListener("dragover", (event) => {
    if (!draggedRow) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const afterRow = getRowAfterCursor(event.clientY);
    if (afterRow == null) {
      tableBody.appendChild(draggedRow);
    } else if (afterRow !== draggedRow) {
      tableBody.insertBefore(draggedRow, afterRow);
    }
  });

  tableBody?.addEventListener("drop", (event) => {
    if (!draggedRow) return;
    event.preventDefault();
    droppedOnTable = true;
  });

  const restoreOrder = (order) => {
    const rows = new Map(
      [...tableBody.querySelectorAll("tr[data-id]")].map((row) => [
        row.dataset.id,
        row,
      ]),
    );
    for (const id of order) {
      if (rows.has(id)) tableBody.appendChild(rows.get(id));
    }
  };

  tableBody?.addEventListener("dragend", () => {
    if (!draggedRow) return;
    draggedRow.classList.remove("is-dragging", "opacity-50");
    draggedRow = null;
    if (!droppedOnTable) {
      restoreOrder(orderBeforeDrag);
      return;
    }
    if (currentOrder().join("\n") !== orderBeforeDrag.join("\n"))
      persistOrder();
  });

  const params = new URLSearchParams(window.location.search);
  if (params.get("saved")) {
    showToast(`Project "${params.get("saved")}" saved.`, "success");
    history.replaceState(null, "", window.location.pathname);
  }

  checkTableEmptyState();
});
