import browser from "webextension-polyfill";
import { STYLE_IDS } from "../../shared/constants.js";
import {
  findDialog,
  parseDiff,
  parseMeta,
  SELECTORS,
} from "./edit-history-parser.js";
import { createOverlay, destroyOverlay } from "./edit-history-ui.js";

const STYLE_ID = STYLE_IDS.EDIT_HISTORY;
const MAX_DIFF_SIZE = 100_000;
const BUTTON_ID = "ghflex-eh-enhance-btn";
const NOTICE_CLASS = "ghflex-eh-notice";
const WIDE_CLASS = "ghflex-eh-wide-modal";

export const editHistory = {
  enabled: false,
  observer: null,
  pollTimer: null,

  enable() {
    if (this.enabled) return;
    this.injectStyles();
    this.setupObserver();
    this.enabled = true;
  },

  disable() {
    if (!this.enabled) return;
    this.observer?.disconnect();
    this.observer = null;
    clearTimeout(this.pollTimer);
    this.pollTimer = null;
    destroyOverlay();
    this.removeStyles();
    this.enabled = false;
  },

  setupObserver() {
    this.observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches?.("[data-portal-root]") || findDialog()) {
            this.waitForDialogContent();
            return;
          }
        }
      }
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
  },

  waitForDialogContent(attempt = 0) {
    if (!this.enabled || attempt > 15) return;
    const dialog = findDialog();
    if (dialog?.querySelector(SELECTORS.header)) {
      this.widenNativeModal(dialog);
      this.injectButton(dialog);
    } else {
      this.pollTimer = setTimeout(
        () => this.waitForDialogContent(attempt + 1),
        200,
      );
    }
  },

  widenNativeModal(dialog) {
    const overlay = dialog.closest(
      '.Box--overlay, .Box-overlay--wide, [role="dialog"]',
    );
    if (overlay) overlay.classList.add(WIDE_CLASS);
  },

  injectButton(dialog) {
    if (!dialog || dialog.querySelector(`#${BUTTON_ID}`)) return;

    const header = dialog.querySelector(SELECTORS.header);
    if (!header) return;

    const btn = document.createElement("button");
    btn.id = BUTTON_ID;
    btn.className = "ghflex-eh-enhance-btn";
    btn.title = "Open enhanced diff viewer";
    btn.textContent = "Split View";
    btn.addEventListener("click", () => this.openEnhancedView(dialog, btn));
    header.appendChild(btn);
  },

  openEnhancedView(dialog, btn) {
    const diffData = parseDiff(dialog);
    if (!diffData) return;

    const totalSize = diffData.oldText.length + diffData.newText.length;
    if (totalSize > MAX_DIFF_SIZE) {
      this.showTooLargeNotice(dialog, totalSize);
      return;
    }

    const meta = parseMeta(dialog);
    createOverlay(diffData.oldText, diffData.newText, meta, btn);
  },

  showTooLargeNotice(dialog, totalSize) {
    dialog.querySelector(`.${NOTICE_CLASS}`)?.remove();

    const format = (n) => n.toLocaleString("en-US");
    const notice = document.createElement("div");
    notice.className = NOTICE_CLASS;
    notice.setAttribute("role", "alert");
    notice.textContent = `This edit is too large for Split View: the old and new texts total ${format(totalSize)} characters and the limit is ${format(MAX_DIFF_SIZE)}. You can still read GitHub's own diff below.`;
    dialog.querySelector(SELECTORS.header)?.after(notice);
  },

  injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const link = document.createElement("link");
    link.id = STYLE_ID;
    link.rel = "stylesheet";
    link.href = browser.runtime.getURL("content/styles/edit-history.css");
    document.head.appendChild(link);
  },

  removeStyles() {
    document.getElementById(STYLE_ID)?.remove();
  },
};
