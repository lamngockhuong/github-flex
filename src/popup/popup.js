import browser from "webextension-polyfill";
import { MESSAGE_ACTIONS } from "../shared/constants.js";
import { getSettings, saveSetting } from "../shared/storage.js";
import { isFirefoxUrl, pickPromo, promoUrl } from "./promo.js";

const SETTING_KEYS = [
  "wideLayout",
  "tableExpand",
  "imageLightbox",
  "gifPicker",
  "sidebarToggle",
  "editHistory",
];

/** Apply i18n translations to elements with data-i18n attribute */
function applyI18n() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    const message = browser.i18n.getMessage(key);
    if (message) el.textContent = message;
  });
}

/** Show one random product by the author, until the user dismisses the card */
function initPromo(settings) {
  if (!settings.showPromo) return;

  const card = document.getElementById("promo");
  const product = pickPromo({
    isFirefox: isFirefoxUrl(browser.runtime.getURL("")),
  });

  document.getElementById("promo-link").href = promoUrl(product);
  document.getElementById("promo-name").textContent = product.name;
  document.getElementById("promo-desc").textContent = browser.i18n.getMessage(
    product.descKey,
  );

  const dismiss = document.getElementById("promo-dismiss");
  const dismissLabel = browser.i18n.getMessage("promoDismiss");
  dismiss.title = dismissLabel;
  dismiss.setAttribute("aria-label", dismissLabel);
  dismiss.addEventListener("click", async () => {
    // Hide only once saved: a failed save would bring the card back next time,
    // so keep it visible for the user to retry.
    try {
      await saveSetting("showPromo", false);
      card.hidden = true;
    } catch (error) {
      console.error("[GitHub Flex] Failed to dismiss promo:", error);
    }
  });

  card.hidden = false;
}

async function init() {
  applyI18n();
  browser.runtime
    .sendMessage({ action: MESSAGE_ACTIONS.CLEAR_BADGE })
    .catch(() => {});
  const settings = await getSettings();

  for (const key of SETTING_KEYS) {
    const checkbox = document.getElementById(key);
    if (!checkbox) continue;

    checkbox.checked = settings[key];
    checkbox.addEventListener("change", async (e) => {
      await saveSetting(key, e.target.checked);
    });
  }

  initPromo(settings);

  // Set version from manifest
  const version = browser.runtime.getManifest().version;
  const versionEl = document.getElementById("app-version");
  if (versionEl) {
    versionEl.textContent = `v${version}`;
  }
}

init();
