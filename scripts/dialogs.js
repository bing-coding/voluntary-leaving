(function (root) {
  const DIALOG_SELECTOR = '[role="dialog"][aria-modal="true"]';
  const CONTROL_SELECTOR = 'button, input, select, textarea, a[href], summary, [tabindex], [contenteditable="true"]';
  const CONTROL_KEYS = ["id", "data-action", "data-screen", "data-tab", "data-forum-thread", "data-library-egg", "data-close-control"];

  function createManager(container) {
    const document = container.ownerDocument;
    const view = document.defaultView;
    const openers = new Map();
    const managedInert = new Map();
    let topKey = "";
    let clickTrigger = null;

    function visible(element) {
      return element.getClientRects().length > 0 && view.getComputedStyle(element).visibility !== "hidden";
    }

    function controls(scope) {
      return [...scope.querySelectorAll(CONTROL_SELECTOR)].filter((element) =>
        !element.disabled && element.tabIndex >= 0 && !element.closest("[inert]") && visible(element)
      );
    }

    function keyFor(dialog) {
      return dialog.getAttribute("data-modal-panel") || dialog.getAttribute("aria-label") || dialog.getAttribute("aria-labelledby");
    }

    function describe(element) {
      if (!element || !container.contains(element)) return null;
      const dialog = element.closest(DIALOG_SELECTOR);
      const scope = dialog || container;
      const attribute = CONTROL_KEYS.find((name) => element.hasAttribute(name));
      if (!attribute) return null;
      const value = element.getAttribute(attribute);
      const matches = [...scope.querySelectorAll(`[${attribute}]`)].filter((item) => item.getAttribute(attribute) === value);
      return { scope: dialog ? keyFor(dialog) : "", attribute, value, index: matches.indexOf(element) };
    }

    function findControl(description, dialogs) {
      if (!description) return null;
      const scope = description.scope ? dialogs.find((dialog) => keyFor(dialog) === description.scope) : container;
      if (!scope) return null;
      const matches = [...scope.querySelectorAll(`[${description.attribute}]`)].filter((item) =>
        item.getAttribute(description.attribute) === description.value
      );
      const element = matches[description.index];
      return element && controls(scope).includes(element) ? element : null;
    }

    function stackingPath(dialog) {
      const path = [];
      for (let element = dialog; element && element !== container; element = element.parentElement) {
        const zIndex = Number.parseInt(view.getComputedStyle(element).zIndex, 10);
        if (!Number.isNaN(zIndex)) path.unshift(zIndex);
      }
      return path;
    }

    function dialogsByLayer() {
      return [...container.querySelectorAll(DIALOG_SELECTOR)].filter(visible).map((dialog, order) => ({
        dialog, order, path: stackingPath(dialog)
      })).sort((a, b) => {
        for (let index = 0; index < Math.max(a.path.length, b.path.length); index += 1) {
          const difference = (a.path[index] || 0) - (b.path[index] || 0);
          if (difference) return difference;
        }
        return a.order - b.order;
      }).map((item) => item.dialog);
    }

    function clearManagedInert() {
      managedInert.forEach((wasInert, element) => {
        if (!wasInert) element.removeAttribute("inert");
      });
      managedInert.clear();
    }

    function isolate(dialog) {
      // Keep the backdrop active for its existing click-to-close handler.
      for (let branch = dialog; branch && branch !== container; branch = branch.parentElement) {
        for (const sibling of branch.parentElement.children) {
          if (sibling === branch) continue;
          managedInert.set(sibling, sibling.hasAttribute("inert"));
          sibling.setAttribute("inert", "");
        }
      }
    }

    function focus(element) {
      element?.focus({ preventScroll: true });
    }

    function firstControl(dialog) {
      const available = controls(dialog);
      if (available.length) return available[0];
      dialog.setAttribute("tabindex", "-1");
      return dialog;
    }

    function resolveOpener(key, dialogs) {
      const visited = new Set();
      let description = openers.get(key);
      while (description?.scope && !dialogs.some((dialog) => keyFor(dialog) === description.scope)) {
        if (visited.has(description.scope)) return null;
        visited.add(description.scope);
        description = openers.get(description.scope);
      }
      return description;
    }

    function capture() {
      const scroll = dialogsByLayer().map((dialog) => ({
        key: keyFor(dialog),
        positions: [dialog, ...dialog.querySelectorAll("*")].filter((element) => element.scrollTop || element.scrollLeft).map((element) => {
          const path = [];
          for (let child = element; child !== dialog; child = child.parentElement) {
            path.unshift([...child.parentElement.children].indexOf(child));
          }
          return { path, top: element.scrollTop, left: element.scrollLeft };
        })
      }));
      return { topKey, active: clickTrigger || describe(document.activeElement), scroll };
    }

    function restore(snapshot = {}) {
      clearManagedInert();
      const dialogs = dialogsByLayer();
      const top = dialogs.at(-1);
      const nextKey = top ? keyFor(top) : "";
      for (const dialog of dialogs) {
        const key = keyFor(dialog);
        if (!openers.has(key)) openers.set(key, snapshot.active);
      }
      const returning = snapshot.topKey && snapshot.topKey !== nextKey
        ? resolveOpener(snapshot.topKey, dialogs)
        : null;
      for (const saved of snapshot.scroll || []) {
        const dialog = dialogs.find((item) => keyFor(item) === saved.key);
        for (const position of saved.positions) {
          const element = position.path.reduce((parent, index) => parent?.children[index], dialog);
          if (element) {
            element.scrollTop = position.top;
            element.scrollLeft = position.left;
          }
        }
      }
      if (top) {
        isolate(top);
        const remembered = snapshot.topKey === nextKey ? snapshot.active : returning;
        const target = remembered?.scope === nextKey ? findControl(remembered, dialogs) : null;
        focus(target || firstControl(top));
      } else if (snapshot.topKey) {
        focus(findControl(returning, dialogs) || controls(container)[0]);
      }
      const currentKeys = new Set(dialogs.map(keyFor));
      for (const key of openers.keys()) {
        if (!currentKeys.has(key)) openers.delete(key);
      }
      topKey = nextKey;
    }

    function handleKeydown(event) {
      if (event.key !== "Tab") return false;
      const top = dialogsByLayer().at(-1);
      if (!top) return false;
      const available = controls(top);
      const first = available[0] || firstControl(top);
      const last = available.at(-1) || first;
      if (!available.includes(document.activeElement)
        || (event.shiftKey && document.activeElement === first)
        || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        focus(event.shiftKey ? last : first);
      }
      return true;
    }

    // Touch browsers do not always focus clicked buttons before their handlers run.
    container.addEventListener("click", (event) => {
      const control = event.target.closest(CONTROL_SELECTOR);
      const trigger = control ? describe(control) : null;
      clickTrigger = trigger;
      // Native clicks can run microtasks between capture and target listeners.
      view.setTimeout(() => {
        if (clickTrigger === trigger) clickTrigger = null;
      }, 0);
    }, true);

    return { capture, restore, handleKeydown };
  }

  root.VoluntaryLeaveDialogs = { createManager };
  if (typeof module !== "undefined" && module.exports) module.exports = root.VoluntaryLeaveDialogs;
})(typeof window !== "undefined" ? window : globalThis);
