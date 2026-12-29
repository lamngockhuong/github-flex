// Keyboard and focus handling for the enhanced view, which opens on top of
// GitHub's own modal dialog. That dialog listens on `document` for Esc and
// pulls focus back whenever it leaves the dialog, so both events are caught
// one step earlier, on `window` in the capture phase.

// Extension overlays that can be opened from content inside the enhanced view.
// While one is open it is the topmost layer and closes itself on Esc.
const LAYERS_ABOVE =
  "#ghflex-lightbox.active, .ghflex-table-fullscreen-overlay";

/**
 * Keep focus inside the overlay and route Esc to it.
 * @returns {() => void} Stops the handling; does not move focus.
 */
export function trapModal(overlay, panel, onEscape) {
  const start = createSentinel();
  const end = createSentinel();
  overlay.prepend(start);
  overlay.append(end);

  const onFocus = (e) => {
    if (!(e.target instanceof Node) || !overlay.contains(e.target)) return;
    // Hide the event from GitHub's focus trap, or it takes the focus back.
    e.stopPropagation();
    if (e.target === end) {
      panel.focus();
    } else if (e.target === start) {
      const stops = panel.querySelectorAll('button, [tabindex="0"]');
      stops[stops.length - 1]?.focus();
    }
  };

  const onKeydown = (e) => {
    if (e.key !== "Escape" && e.key !== "Tab") return;
    const covered = document.querySelector(LAYERS_ABOVE) !== null;

    if (e.key === "Escape") {
      // GitHub's dialog ignores an Esc that is already default-prevented.
      e.preventDefault();
      if (covered) return;
      e.stopPropagation();
      onEscape();
    } else if (!covered && !overlay.contains(document.activeElement)) {
      e.preventDefault();
      e.stopPropagation();
      panel.focus();
    }
  };

  window.addEventListener("focus", onFocus, true);
  window.addEventListener("keydown", onKeydown, true);
  panel.focus();

  return () => {
    window.removeEventListener("focus", onFocus, true);
    window.removeEventListener("keydown", onKeydown, true);
  };
}

// Focusable edge marker: reaching it with Tab means focus is leaving the panel.
function createSentinel() {
  const sentinel = document.createElement("span");
  sentinel.tabIndex = 0;
  sentinel.setAttribute("aria-hidden", "true");
  return sentinel;
}
