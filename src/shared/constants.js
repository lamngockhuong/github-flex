// Default settings for GitHub Flex extension
export const SETTINGS_DEFAULTS = {
  wideLayout: true,
  tableExpand: true,
  imageLightbox: true,
  gifPicker: true,
  sidebarToggle: true,
  editHistory: true,
  // Popup card for the author's other products; false once dismissed
  showPromo: true,
};

// Chrome storage keys
export const STORAGE_KEYS = {
  SETTINGS: "settings",
};

// Feature style IDs (for dynamically injected CSS)
// Note: wide-layout and table-expand CSS load via manifest at document_start,
// so they have no entry here - injecting them later causes a visible reflow.
export const STYLE_IDS = {
  GIF_PICKER: "ghflex-gif-picker-styles",
  SIDEBAR_TOGGLE: "ghflex-sidebar-toggle-styles",
  EDIT_HISTORY: "ghflex-edit-history-styles",
};

// Sidebar toggle storage key (localStorage for per-page state)
export const SIDEBAR_TOGGLE_STORAGE_KEY = "ghflex-sidebar-hidden";

// Table expand storage prefix
export const TABLE_EXPAND_STORAGE_PREFIX = "ghflex-table-expand";

// GIF picker API.
// Cloudflare Worker proxying the Giphy API, by @aldilaff:
// https://github.com/aldilaff/github-gifs
// Third-party service - responses are treated as untrusted (see url-safety.js).
export const GIF_API_URL = "https://github-gifs.aldilaff6545.workers.dev";
export const GIF_DEBOUNCE_DELAY = 300;

// Brand color (matches --gf-primary in colors.css and --primary in popup.css)
export const BRAND_COLOR = "#8957e5";

// Service worker message actions
export const MESSAGE_ACTIONS = {
  FETCH_IMAGE: "fetchImage",
  FETCH_GIFS: "fetchGifs",
  CLEAR_BADGE: "clearBadge",
};

// GitHub toolbar selector (shared between toolbar detection strategies)
export const TOOLBAR_SELECTOR = '.toolbar, [role="toolbar"], markdown-toolbar';

// External links for context menu and popup
export const EXT_LINKS = {
  website: "https://github-flex.ohnice.app",
  github: "https://github.com/lamngockhuong/github-flex",
  issues: "https://github.com/lamngockhuong/github-flex/issues",
  changelog:
    "https://github.com/lamngockhuong/github-flex/blob/main/CHANGELOG.md",
};

// Context menu items (single source of truth)
export const CONTEXT_MENU_ITEMS = [
  { key: "website", title: "Website" },
  { key: "github", title: "GitHub" },
  { key: "issues", title: "Report Issue" },
  { key: "changelog", title: "Changelog" },
];
