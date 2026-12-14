import { Component, Fragment, h, options, render } from "preact";

if (typeof window !== "undefined" && window.__PREACT_SYNC_RENDER__) {
  options.debounceRendering = (cb) => cb();
}

let activeMount = null;
let activeSubMount = null;
const activeModalMounts = new Set();

function unmountTarget(entry) {
  if (!entry) return;
  try {
    render(null, entry.host);
  } finally {
    if (entry.host.parentNode === entry.container) {
      entry.container.removeChild(entry.host);
    }
  }
}

/**
 * Unmount the active Preact page tree cleanly so hook effects and
 * listeners tear down before a vanilla JS or Preact route renders.
 */
export function unmountPage(targetContainer) {
  if (activeSubMount && (!targetContainer || activeSubMount.container === targetContainer || targetContainer.contains(activeSubMount.container))) {
    const sub = activeSubMount;
    activeSubMount = null;
    unmountTarget(sub);
    if (targetContainer && targetContainer === sub.container) return;
  }
  if (!activeMount) return;
  if (targetContainer && activeMount.container !== targetContainer) return;
  const main = activeMount;
  activeMount = null;
  unmountTarget(main);
}

/**
 * Render a Preact element inside a dedicated child host within `container`.
 * Using an owned child element prevents Preact's internal DOM tracking from
 * colliding with legacy routes that assign `container.innerHTML` directly.
 */
export function mountPage(container, element) {
  if (!container) return;

  // Nested sub-page mount (e.g. a Settings category mounted inside #settingsContent
  // while SettingsView owns #page).
  if (activeMount && activeMount.container !== container && activeMount.container.contains(container) && activeMount.host.isConnected) {
    if (activeSubMount && (activeSubMount.container !== container || !activeSubMount.host.isConnected)) {
      const oldSub = activeSubMount;
      activeSubMount = null;
      unmountTarget(oldSub);
    }
    let subHost = activeSubMount && activeSubMount.container === container ? activeSubMount.host : null;
    if (!subHost) {
      container.innerHTML = "";
      subHost = container.ownerDocument.createElement("div");
      subHost.className = "crm-preact-root";
      container.appendChild(subHost);
      activeSubMount = { container, host: subHost };
    }
    render(element, subHost);
    return;
  }

  if (activeMount && (activeMount.container !== container || !activeMount.host.isConnected)) {
    unmountPage();
  } else if (activeSubMount) {
    const oldSub = activeSubMount;
    activeSubMount = null;
    unmountTarget(oldSub);
  }

  let host = activeMount && activeMount.container === container ? activeMount.host : null;
  if (!host) {
    container.innerHTML = "";
    host = container.ownerDocument.createElement("div");
    host.className = "crm-preact-root";
    container.appendChild(host);
    activeMount = { container, host };
  }

  render(element, host);
}

/**
 * Render a Preact form or content tree inside a dedicated sub-container
 * (used for Settings category panes and inline widgets).
 */
export function mountSubtree(container, element) {
  if (!container) return () => {};
  container.innerHTML = "";
  const host = container.ownerDocument.createElement("div");
  host.className = "crm-preact-root";
  container.appendChild(host);
  render(element, host);
  return () => {
    render(null, host);
    if (host.parentNode === container) container.removeChild(host);
  };
}

class ModalErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, retryKey: 0 };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    if (typeof console !== "undefined" && console.error) {
      console.error("[openPreactModal] Modal render error:", error);
    }
  }
  render() {
    if (this.state.error) {
      const msg = (this.state.error && this.state.error.message) || "Could not render this form.";
      return h(
        "div",
        { class: "modal-body" },
        h("div", { class: "empty-state", role: "alert" },
          h("div", { class: "empty-title" }, "Could not open this dialog"),
          h("div", { class: "empty-desc" }, msg),
          h("div", { class: "modal-error-actions" },
            h("button", { type: "button", class: "btn", "data-role": "modal-error-retry",
              onClick: () => this.setState({ error: null, retryKey: this.state.retryKey + 1 }) }, "Retry"),
            h("button", { type: "button", class: "btn btn-primary", "data-role": "modal-error-close",
              onClick: () => this.props.onClose && this.props.onClose() }, "Close"),
          ),
        ),
      );
    }
    return h(Fragment, { key: this.state.retryKey }, this.props.children);
  }
}

/**
 * Open a CRM modal via `App.app.openModal`, mounting reactive Preact
 * `.modal-body` and optional `.modal-footer` content inside it while
 * preserving focus trapping, Escape/backdrop close, and viewport sizing.
 */
export function openPreactModal({ title, wide = false, extraClass = "", renderContent, onClose }) {
  let contentHost = null;
  let handle = null;
  const modalHandle = {
    close: (...args) => handle && handle.close(...args),
    get el() {
      return handle ? (handle.el || handle.modal) : null;
    },
    get modal() {
      return handle ? (handle.modal || handle.el) : null;
    },
  };
  handle = window.App.app.openModal({
    title,
    wide,
    extraClass,
    body: "",
    footer: "",
    onOpen: (modal) => {
      const placeholderBody = modal.querySelector(".modal-body");
      if (!placeholderBody) return;
      contentHost = modal.ownerDocument.createElement("div");
      contentHost.style.display = "contents";
      placeholderBody.replaceWith(contentHost);
      activeModalMounts.add(contentHost);
      try {
        render(h(ModalErrorBoundary, { onClose: () => modalHandle.close() }, h(Fragment, null, renderContent(modalHandle))), contentHost);
      } catch (err) {
        if (typeof console !== "undefined" && console.error) {
          console.error("[openPreactModal] Sync render error:", err);
        }
        render(
          h("div", { class: "modal-body" },
            h("div", { class: "empty-state", role: "alert" },
              h("div", { class: "empty-title" }, "Could not open this dialog"),
              h("div", { class: "empty-desc" }, (err && err.message) || "Could not render this form."),
              h("button", { type: "button", class: "btn btn-primary", "data-role": "modal-error-close",
                onClick: () => modalHandle.close() }, "Close"),
            ),
          ),
          contentHost,
        );
      }
    },
    onClose: () => {
      if (contentHost) {
        render(null, contentHost);
        activeModalMounts.delete(contentHost);
        contentHost = null;
      }
      if (typeof onClose === "function") onClose();
    },
  });
  return handle;
}

if (typeof window !== "undefined") {
  window.App = window.App || {};
  window.App.unmountPage = unmountPage;
}
