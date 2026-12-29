# System Architecture

## High-Level Overview

GitHub Flex is a cross-browser Manifest V3 extension (Chrome 88+, Firefox 142+) that enhances GitHub's interface through DOM manipulation and CSS injection. No backend services, no GitHub API integration-pure client-side enhancement. Uses webextension-polyfill to abstract browser-specific APIs (chrome._vs browser._).

```
┌──────────────────────────────────────────────────────────────┐
│       Chrome Browser (88+) / Firefox Browser (142+)          │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │              github.com (SPA)                          │  │
│  │  ┌──────────────────────────────────────────────────┐  │  │
│  │  │         Content Script (main.js)                 │  │  │
│  │  │  ┌────────────────────────────────────────────┐  │  │  │
│  │  │  │ Feature Modules (6 independent units)      │  │  │  │
│  │  │  │  • Wide Layout                             │  │  │  │
│  │  │  │  • Table Expand                            │  │  │  │
│  │  │  │  • Image Lightbox                          │  │  │  │
│  │  │  │  • GIF Picker                              │  │  │  │
│  │  │  │  • Sidebar Toggle                          │  │  │  │
│  │  │  │  • Edit History                            │  │  │  │
│  │  │  └────────────────────────────────────────────┘  │  │  │
│  │  └──────────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                              │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │  Popup UI  │  │  Storage     │  │ Service Worker /     │  │
│  │ (settings) │◄─┤ (browser.*)  │◄─│ Background Scripts   │  │
│  └────────────┘  │   .sync      │  │ (lifecycle)          │  │
│                  └──────────────┘  └──────────────────────┘  │
│                                                              │
│         webextension-polyfill (browser.* wrapper)            │
└──────────────────────────────────────────────────────────────┘
                           │
                           │ GIF Search (HTTPS)
                           ▼
              ┌────────────────────────┐
              │  Cloudflare Worker     │
              │ (GIF API Proxy)        │
              └────────────────────────┘
```

## Component Architecture

### 1. Extension Components

#### Service Worker / Background Script

```
src/background/service-worker.js (110 LOC)
├── Purpose: Extension lifecycle management, context menu, proxy services
├── Runs: On extension install/update, on message from content script
├── Capabilities:
│   ├── Listen to browser.runtime events (webextension-polyfill)
│   ├── Context menu management (quick links to Website, GitHub, Issues, Changelog)
│   ├── GIF API proxy (bypass Firefox CSP for API requests)
│   ├── Image proxy (base64 encode GIF images for CSP bypass)
│   └── Chrome: 30-second limit; Firefox: longer timeout
├── Chrome Mode: service_worker (MV3)
└── Firefox Mode: background.scripts (MV3)
```

**Why minimal?** Manifest V3 background contexts are event-driven, not long-running. All feature logic lives in content scripts for direct DOM access. **Browser Abstraction:** webextension-polyfill maps `browser.runtime` to `chrome.runtime` on Chrome, providing unified API.

#### Content Script (Injected)

```
src/content/main.js (70 LOC)
├── Injection: document_idle on github.com/* and gist.github.com/*
├── Responsibilities:
│   ├── Load settings from chrome.storage.sync
│   ├── Initialize enabled features
│   ├── Listen for setting changes
│   └── Toggle features dynamically (no reload required)
└── Lifetime: Per-tab (destroyed on navigation away from GitHub)
```

**Execution Flow:**

1. GitHub page loads
2. Browser (Chrome/Firefox) injects main.js at document_idle
3. main.js fetches settings via webextension-polyfill
4. Calls `feature.enable()` for each enabled feature
5. Listens for browser.storage.onChanged events (polyfilled from chrome.storage)

#### Popup UI (User Settings)

```
src/popup/popup.{html,css,js} (43 LOC JS)
├── Trigger: User clicks extension icon
├── UI: 6 checkboxes (one per feature), dismissible promo card (promo.js)
├── Flow:
│   ├── Load current settings on open
│   ├── Bind checkbox change handlers
│   ├── Save to chrome.storage.sync on toggle
│   └── Content script receives onChanged event
└── Lifetime: Destroyed when popup closes
```

**Why separate from content script?** Popup runs in isolated context-can't directly access GitHub page. Settings flow through browser.storage API (webextension-polyfill).

### 2. Feature Modules

Each feature is a self-contained module with zero cross-dependencies.

#### Module Interface

```javascript
{
  enabled: boolean,         // Current activation state
  observer: MutationObserver | null,  // DOM change watcher
  // ... feature-specific state

  enable(): void,          // Activate feature
  disable(): void,         // Deactivate and cleanup

  // Private helpers (not exposed)
  _injectStyles(): void,
  _setupObserver(): void,
  _cleanup(): void,
}
```

#### Dependency Graph

```
main.js
  ├─► wideLayout      ─┐
  ├─► tableExpand     ─┤
  ├─► imageLightbox   ─┼─► shared/storage.js
  ├─► gifPicker       ─┤    shared/constants.js
  ├─► sidebarToggle   ─┤    shared/icons.js
  └─► editHistory     ─┘    shared/dom.js

tableExpand (internal dependency graph):
  table-expand.js (controller)
    ├─► table-column-resize.js (drag-to-resize columns, width persistence)
    ├─► table-column-toggle.js (per-column hide/show)
    ├─► table-cell-clamp.js (cap oversized cell height / column width)
    ├─► table-utils.js (shared getTableKey/JSON store/toolbar-button/storage-entry helpers, used by the three above and by the controller itself)
    └─► image-lightbox.js (re-processes images inside the fullscreen table clone)

editHistory (internal dependency graph):
  edit-history.js (controller)
    ├─► edit-history-parser.js (DOM parsing)
    └─► edit-history-ui.js (overlay rendering)
          ├─► edit-history-diff.js (word-level diff)
          ├─► edit-history-modal.js (focus trap, Esc routing)
          └─► edit-history-markdown.js (markdown renderer)

(No horizontal dependencies between top-level features, except where an orchestrator explicitly composes a sibling — see table-expand → image-lightbox above)
```

### 3. Data Storage Architecture

#### Browser Storage Sync (Global Settings)

```
browser.storage.sync (webextension-polyfill)
└── "settings" (object)
    ├── wideLayout: true
    ├── tableExpand: true
    ├── imageLightbox: true
    ├── gifPicker: true
    ├── sidebarToggle: true
    └── editHistory: false
```

**Characteristics:**

- Syncs across devices (Chrome/Firefox signed-in users)
- 100KB quota (we use ~0.1KB)
- Async API (Promise-based)
- Cached in `shared/storage.js` to avoid repeated reads
- webextension-polyfill abstracts chrome.storage.sync to browser.storage.sync

**Access Pattern:**

```
Popup writes → browser.storage.sync.set() [polyfilled]
                        ↓
            browser.storage.onChanged event [polyfilled]
                        ↓
            Content script receives change
                        ↓
            Calls feature.enable() or disable()
```

#### LocalStorage (Per-Page State)

```
localStorage (per-origin, github.com)
├── "ghflex-zen-hidden": "true"
├── "ghflex-table-expand-state": '{"pathname:table-0": true, ...}'
└── "ghflex-table-col-widths": '{"Header1|Header2": {"collapsed": [w1, w2], "expanded": [w1, w2]}, ...}'
```

**Characteristics:**

- Per-page ephemeral state (doesn't sync)
- Synchronous API
- Survives page reload, not browser restart
- Used for UI state that shouldn't persist globally

**Why not chrome.storage?** Zen mode and table expand states are contextual to specific pages-no need to sync across devices.

## Feature Deep Dives

### Wide Layout

**Architecture:** CSS injected at document_start (FOUC prevention)

```
Page load starts
        ↓
early-inject.js runs (document_start)
        ├─► CSS already injected via manifest
        └─► Check chrome.storage.sync
                ├─► wideLayout=false → add .ghflex-wide-layout-disabled
                └─► wideLayout=true/undefined → do nothing (CSS applies)
        ↓
CSS selector: html:not(.ghflex-wide-layout-disabled) .container-xl
        ↓
Content renders wide immediately (no flash)
```

**Why this pattern?** Previous approach loaded CSS via JS at document_idle, causing visible layout shift. Now CSS is bundled in manifest and applies synchronously before first paint.

**Runtime toggle:** `wide-layout.js` only adds/removes disabled class for popup toggle.

### Table Expand

**Architecture:** DOM wrapper + state persistence + draggable column resize + cell/column clamping

```
Feature enabled
        ↓
processTables() runs
        ├─► Queries: .markdown-body table
        ├─► Wraps each in: .ghflex-table-wrapper
        ├─► Injects buttons: expand + fullscreen
        ├─► Restores expand state from localStorage
        ├─► addResizeHandles(table)
        │       ├─► Adds drag handles on <th> right borders
        │       ├─► Restores saved column widths (keyed by header text)
        │       └─► Sets table-layout: fixed with explicit column widths
        ├─► addColumnToggles(table, btnGroup)
        │       └─► Adds per-column hide/show buttons + "restore all" control
        └─► addCellClamps(table, btnGroup)
                ├─► Wraps each tbody td's children in div.ghflex-cell-clamp
                ├─► CSS caps wrapper max-height: 7.5em and td width: 40em
                ├─► ResizeObserver + scrollHeight check flags genuine overflow only
                └─► Adds table-level unclamp button to btnGroup
                ↓
User clicks expand button
        ↓
toggleExpand(table, index)
        ├─► Toggles class: .ghflex-table-expanded
        ├─► Saves state: localStorage[pathname:table-{index}] = true
        ├─► refreshColumnWidths(table) — swaps to the new state's saved widths,
        │       or reverts to the browser's own sizing if none were saved for it
        └─► Button icon updates
                ↓
User drags column border
        ↓
startResize(event, table, headerCells, colIndex, tableKey)
        ├─► Tracks mousedown X position
        ├─► Updates column width on mousemove (min 50px)
        ├─► On mouseup: saves widths to localStorage, under whichever of
        │       collapsed/expanded the table is currently in
        └─► Key: getTableKey(table) — header texts joined by "|" (shared across
                pages; ignores extension-injected elements so the key doesn't
                drift once controls like the column-hide button exist)
                ↓
User clicks an overflowing cell
        ↓
onTableClick(event)
        ├─► Ignored if click hit a link/button/image/input, or if it ended a text selection
        ├─► Only a cell that hides something can open a row; any cell of an open
        │       row closes it again
        └─► Toggles .ghflex-row-open on that cell's <tr>, lifting the cap off
                every cell in the row at once
                ↓
User clicks the table's unclamp button
        ↓
        ├─► Toggles .ghflex-cells-unclamped on the table (disables the height cap)
        ├─► Closes any open row: a table-wide suspend subsumes the row-level one
        ├─► Saves choice: localStorage[ghflex-table-cells-unclamped][tableKey] = true
        └─► Re-runs overflow detection (skipped entirely while unclamped)
                ↓
User clicks fullscreen
        ↓
openFullscreen(table)
        ├─► Creates overlay: position: fixed, z-index: 100002
        ├─► Deep-clones the table into the overlay
        ├─► Adds fresh resize handles to the clone
        ├─► Adds fresh column-hide toggles to the clone
        ├─► Adds cell clamps to the clone too — same persisted per-table choice,
        │       own toolbar toggle button; the clone keeps its inherited
        │       .ghflex-row-open classes, so a row expanded on the page stays
        │       expanded in fullscreen
        └─► Stores reference: this.fullscreenTable
                ↓
GitHub SPA navigation (e.g., file → another file)
        ↓
MutationObserver fires
        ↓
Debounced processTables() runs (100ms delay)
        ├─► Detects new tables
        ├─► Wraps and injects buttons + resize handles
        └─► Restores state for new URL
```

**Expand State Key Pattern:** `pathname:table-index`

- Example: `/user/repo/blob/main/README.md:table-0`
- Ensures state isolation per-page

**Column Width Key Pattern:** Header text joined by `|`, skipping any element carrying a `ghflex-` class (the extension's own injected controls, e.g. the column-hide button) so the key doesn't drift once those exist

- Example: `"File|Change"` → `{ collapsed: [250, 500], expanded: [300, 600] }`
- Shared across pages — identical table structures get the same saved widths
- Collapsed and expanded widths are tracked separately; fullscreen counts as expanded. A legacy bare-array entry (from before per-state widths) is honoured for either state and migrated to both on the next drag

**Why Debounce?** GitHub's SPA triggers hundreds of mutations during navigation. Debouncing prevents excessive processing.

**Why wrap cell children in a `div`, not `max-height` on the `<td>` directly?** Browsers treat `max-height` on a table cell as a minimum, not a cap, so the constraint has to live on a block-level child instead. The wrap moves (never clones) the cell's existing children, so listeners bound by other features — image-lightbox in particular — keep working.

**Why is the feature purely visual?** The DOM keeps every node; clamping only changes CSS (`max-height`/`overflow`) and toggles classes. Copy/paste, Ctrl+F, and image-lightbox wiring on clamped cells all continue to work unchanged.

### Image Lightbox

**Architecture:** Event delegation + transform-based zoom

```
Feature enabled
        ↓
Sets up click listener on document.body (delegation)
        ↓
User clicks .markdown-body img
        ↓
handleClick(event)
        ├─► Creates overlay: position: fixed, backdrop
        ├─► Clones image into overlay
        └─► Sets up interaction handlers:
                ├─► Wheel: zoom (scale transform)
                ├─► Mousedown → Mousemove: pan (translate transform)
                └─► Click overlay: close
                        ↓
User scrolls wheel
        ↓
handleWheel(event)
        ├─► Calculates delta: event.deltaY
        ├─► Updates scale: current * (1 ± 0.1)
        ├─► Clamps: 0.1 ≤ scale ≤ 10
        └─► Applies transform: `scale(${scale})`
                ↓
User drags (when zoomed)
        ↓
handleMouseMove(event)
        ├─► Calculates delta: currentPos - startPos
        ├─► Updates position: {x, y} += delta
        └─► Applies transform: `translate(${x}px, ${y}px) scale(${scale})`
                ↓
User clicks overlay background
        ↓
closeLightbox()
        ├─► Removes overlay from DOM
        ├─► Removes event listeners
        └─► Resets state: {scale: 1, position: {x: 0, y: 0}}
```

**Stacking over a fullscreen table:** the lightbox can be opened from an image inside the fullscreen table overlay, so its z-index (100003) is one above that overlay (100002). Its keydown listener runs in the capture phase and stops Esc from propagating, so one Esc closes only the lightbox. `closeLightbox()` keeps the page scroll lock while a fullscreen table is still open.

**Why Transforms?** GPU-accelerated, no reflow. Better performance than changing width/height.

### GIF Picker

**Architecture:** Modal UI + Service Worker proxy + API integration + text processing

**CSP Bypass Mechanism:**
GitHub's Content Security Policy blocks images from external domains (giphy.com). The extension uses a service worker to proxy image fetches:

```
Content Script                    Service Worker                  Giphy
     │                                  │                          │
     ├─ sendMessage(FETCH_IMAGE, url) ─►│                          │
     │                                  ├─ fetch(url) ────────────►│
     │                                  │◄─ ArrayBuffer ───────────┤
     │                                  ├─ btoa(binary) to base64   │
     │◄─ sendResponse(base64) ◄────────┤                          │
     │                                  │                          │
     ├─ atob(base64) → binary           │                          │
     ├─ new Blob([binary])              │                          │
     ├─ URL.createObjectURL(blob)       │                          │
     └─ img.src = blob: URL             │                          │
        (allowed by CSP)                │                          │
```

**Feature Flow:**

```
Feature enabled
        ↓
Observes DOM for comment toolbars (including React-based editors)
        ├─► Tries: form ancestor with toolbar
        ├─► Tries: React containers (CommentBox, MarkdownEditor)
        ├─► Tries: DOM walk up from textarea
        ├─► Detects: .toolbar, [role="toolbar"], markdown-toolbar
        └─► Injects GIF button
                ↓
User clicks GIF button
        ↓
openModal(textarea)
        ├─► Stores reference: this.currentTextarea = textarea
        ├─► Increments renderGeneration counter (prevents stale callbacks)
        ├─► Creates modal:
        │       ├─► Search input (focused)
        │       ├─► Results grid (3-column, 150px rows)
        │       └─► Close button
        └─► Appends to document
                ↓
User types search query
        ↓
handleSearchInput(event)
        ├─► Normalizes Vietnamese diacritics: "tieng viet" → "tiếng việt"
        ├─► Debounces (300ms delay, self-contained timer)
        └─► Calls searchGifs(normalizedQuery)
                ↓
searchGifs(query)
        ├─► Fetches: GET ${GIF_API_URL}?q=${encodedQuery}
        ├─► Parses JSON response
        └─► Calls renderGifs(gifs)
                ↓
renderGifs(gifs)
        ├─► Revokes old blob URLs (cleanup)
        ├─► Creates img elements for each GIF
        ├─► For each img:
        │   └─► Calls proxyLoadImage(img, gifUrl, currentGeneration)
        │       ├─► Sends FETCH_IMAGE to service worker
        │       ├─► Checks generation before processing
        │       ├─► Creates blob URL from base64
        │       └─► Sets img.src = blob URL
        └─► Adds overlay with Insert/Copy buttons
                ↓
User clicks a GIF
        ↓
insertGif(gifData) or copyGifUrl(gifData)
        ├─► Validates URL: isValidGifUrl() (only giphy/giphycdn allowed)
        ├─► Escapes title: escapeMarkdown()
        ├─► Generates markdown: `![${escapedTitle}](${validatedUrl})`
        ├─► Inserts at cursor (for insert) or copies to clipboard (for copy)
        ├─► Triggers input event (for GitHub's auto-preview)
        └─► Closes modal and revokes blob URLs
```

**Vietnamese Normalization:**
Uses regex-based character mapping instead of split/map/join for better performance:

```javascript
const VIET_REGEX = new RegExp(`[${Object.keys(VIET_MAP).join("")}]`, "g");
function normalizeVietnamese(text) {
  return text.replace(VIET_REGEX, (ch) => VIET_MAP[ch]);
}
```

**Vietnamese Normalization:**

```javascript
const vietnameseMap = {
  "tieng viet": "tiếng việt",
  "ha noi": "hà nội",
  "viet nam": "việt nam",
  // ... 50+ mappings
};

function normalizeVietnamese(text) {
  let normalized = text.toLowerCase();
  for (const [unaccented, accented] of Object.entries(vietnameseMap)) {
    normalized = normalized.replace(unaccented, accented);
  }
  return normalized;
}
```

**Security Validation:**

```javascript
function isValidGifUrl(url) {
  try {
    const parsed = new URL(url);
    const allowedHosts = [
      "giphy.com",
      "media.giphy.com",
      "media0.giphy.com",
      "media1.giphy.com",
      "media2.giphy.com",
      "media3.giphy.com",
      "media4.giphy.com",
    ];
    return allowedHosts.some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}

function escapeMarkdown(text) {
  return text.replace(/[[\]()]/g, "\\$&");
}
```

**Why Cloudflare Worker?**

- Hides Giphy API key (not exposed in extension source)
- Enables rate limiting (prevents abuse)
- Single point of control for API changes

### Sidebar Toggle

**Architecture:** Keyboard shortcut + localStorage persistence

```
Feature enabled
        ↓
Detects repository sidebar: .Layout-sidebar
        ↓
Injects toggle button in navigation
        ↓
Sets up keyboard listener: Alt+M
        ↓
Loads state from localStorage: "ghflex-zen-hidden"
        ↓
If state === "true", applies .ghflex-sidebar-hidden to body
        ↓
User presses Alt+M (or clicks button)
        ↓
toggle()
        ├─► Toggles class: body.classList.toggle("ghflex-sidebar-hidden")
        ├─► Saves state: localStorage["ghflex-zen-hidden"] = isHidden
        └─► Updates button icon
                ↓
CSS hides sidebar:
        .ghflex-sidebar-hidden .Layout-sidebar {
          display: none !important;
        }
        ↓
GitHub SPA navigation (e.g., Code → Issues → Code)
        ↓
MutationObserver fires
        ↓
Checks if sidebar exists on new page
        ├─► If yes: restore state from localStorage
        └─► If no: do nothing (page has no sidebar)
```

**State Persistence:**

```javascript
// Save
localStorage.setItem("ghflex-zen-hidden", String(isHidden));

// Load
const stored = localStorage.getItem("ghflex-zen-hidden");
const isHidden = stored === "true";
```

**Why String Conversion?** localStorage only stores strings. Boolean `true` must be explicitly compared as string `"true"`.

### Edit History

**Architecture:** MutationObserver + dialog parsing + enhanced overlay with 3 view modes

```
Feature enabled
        ↓
MutationObserver watches document.body
        ↓
GitHub user clicks "edited" on a comment
        ↓
GitHub opens native edit history dialog
        ↓
Observer detects [data-portal-root] or EditHistoryDialog
        ↓
waitForDialogContent() polls for dialog header (max 15 attempts, 200ms each)
        ↓
widenNativeModal(dialog)
        ├─► Adds .ghflex-eh-wide-modal class
        └─► Native modal expands to 90vw / max 1400px
        ↓
injectButton(dialog)
        ├─► Creates "Split View" button
        └─► Appends to EditHistoryDialogHeader
        ↓
User clicks "Split View" button
        ↓
openEnhancedView(dialog)
        ├─► parseDiff(dialog)
        │       ├─► Reads diff container from GitHub DOM
        │       ├─► Iterates rows: added/removed/changed/unchanged
        │       ├─► For changed lines: separates old/new word spans
        │       └─► Returns { oldText, newText }
        ├─► parseMeta(dialog)
        │       └─► Extracts: avatarUrl, author, displayTime
        ├─► Size check: oldText + newText ≤ 100,000 characters
        │       └─► Over the limit: notice in GitHub's dialog, no overlay
        └─► createOverlay(oldText, newText, meta)
                ├─► computeWordDiff(oldText, newText) via `diff` library
                ├─► Builds panel: header + body + footer
                ├─► Header: title, author meta, view toggles, close button
                ├─► Footer: word stats (+N −N words), Esc hint
                ├─► trapModal(): moves focus into the panel
                └─► Default view: "Split" (side-by-side)
        ↓
View Mode: Split (side-by-side)
        ├─► buildSideBySide(parts) → oldSegments + newSegments
        ├─► Left pane: "Old" with removed/unchanged text
        ├─► Right pane: "New" with added/unchanged text
        └─► Synced scrolling between panes
        ↓
View Mode: Unified
        ├─► buildUnified(parts) → single segment list
        └─► Inline added/removed/unchanged spans
        ↓
View Mode: Preview (rendered markdown)
        ├─► buildAnnotatedTexts(parts) → markdown with marker chars
        ├─► renderMarkdown(container, text) → safe DOM rendering
        ├─► highlightMarkers() → wraps diff markers in styled spans
        └─► Side-by-side rendered markdown with diff highlights
        ↓
User presses Esc, clicks the close button or the backdrop
        ↓
destroyOverlay()
        ├─► Removes the window keydown and focus listeners
        ├─► Removes overlay from DOM
        ├─► Restores body overflow
        └─► Returns focus to the "Split View" button
```

**Esc and focus (`edit-history-modal.js`):** GitHub's dialog stays open underneath. It closes on Esc through a `document` listener, and its focus trap (a `focus` listener on `document`, capture phase) takes focus back from anything outside the dialog. The enhanced view catches both events on `window` in the capture phase, before they reach `document`. While the lightbox or a fullscreen table is open above it, it only calls `preventDefault()` on Esc: that layer closes itself and GitHub's dialog ignores the event.

**Markdown Renderer (`edit-history-markdown.js`):**

XSS-safe renderer that creates DOM elements directly (no innerHTML with user data):
- Block elements: headers (h1-h6), paragraphs, blockquotes, code blocks, lists (ul/ol), tables, horizontal rules
- Inline elements: bold, italic, strikethrough, code, links, images
- Safe HTML tags: whitelisted set (h1-h6, p, span, div, em, strong, etc.)
- Safe attributes: whitelisted set (id, class, title, name, open)

**Why Not GitHub's Native Viewer?** GitHub's edit history dialog shows a basic line-by-line diff. The enhanced viewer adds:
1. Wider modal for better readability
2. Word-level diff highlighting (not just line-level)
3. Side-by-side comparison
4. Rendered markdown preview with diff highlighting
5. Word count statistics

**Selector Strategy:** Feature relies on GitHub's internal CSS module class names (e.g., `EditHistoryDialogContainer`, `diffContainer`, `diffLine`). Selectors match the class name substring only, since GitHub adds and drops the `<Component>-module__` prefix between builds. Enabled by default.

## Communication Patterns

### Popup ↔ Content Script

**No Direct Messaging:** Uses browser.storage as message bus (webextension-polyfill)

```
┌──────────┐                  ┌──────────────────┐                  ┌────────────────┐
│  Popup   │                  │ browser.storage  │                  │ Content Script │
│          │                  │      .sync       │                  │                │
│  User    │──set(settings)──►│ (polyfilled)     │──onChanged event►│  Receives      │
│  toggles │                  │  {settings: {}}  │                  │  new settings  │
│  feature │                  │                  │                  │                │
│          │◄─get(settings)───│                  │                  │                │
│  On open │                  │                  │                  │                │
└──────────┘                  └──────────────────┘                  └────────────────┘
```

**Why Not browser.runtime.sendMessage?**

- browser.storage provides built-in persistence
- onChanged event broadcasts to all tabs automatically
- No need to maintain active message ports
- webextension-polyfill ensures compatibility across Chrome and Firefox

### Feature ↔ Shared Utilities

**Unidirectional Import:** Features import from shared, never the reverse

```
shared/storage.js
    ↑
    │ import { getSettings }
    │
main.js
    ↑
    │ import { wideLayout }
    │
wideLayout.js (imports nothing)
```

**Why No Circular Dependencies?**

- Easier to reason about data flow
- Prevents initialization order issues
- Simplifies testing (mock shared utilities)

### Content Script ↔ GitHub DOM

**Event Delegation Pattern:**

```javascript
// ✓ Good: Single listener, handles all future elements
document.body.addEventListener("click", (e) => {
  if (e.target.matches(".ghflex-gif-btn")) {
    handleGifButtonClick(e.target);
  }
});

// ✗ Bad: Must re-bind on every DOM change
document.querySelectorAll(".ghflex-gif-btn").forEach((btn) => {
  btn.addEventListener("click", handleGifButtonClick);
});
```

**MutationObserver for SPA Navigation:**

```javascript
this.observer = new MutationObserver((mutations) => {
  // GitHub's SPA changed the DOM
  clearTimeout(this.debounceTimer);
  this.debounceTimer = setTimeout(() => {
    this.processNewElements(); // Re-scan and initialize
  }, 100);
});

this.observer.observe(document.body, {
  childList: true, // Watch for added/removed nodes
  subtree: true, // Watch entire tree, not just direct children
});
```

**Why Not popstate Event?** GitHub's SPA uses pushState without firing popstate. MutationObserver is more reliable.

## Security Architecture

### Threat Model

**In Scope:**

- XSS via unsanitized user input (GIF titles, search queries)
- MITM on GIF API requests (enforced HTTPS)
- Malicious URLs in generated markdown (domain whitelist)

**Out of Scope:**

- GitHub account compromise (extension has no auth)
- Browser/OS vulnerabilities (Chrome's responsibility)
- Phishing (extension doesn't collect credentials)

### Defense Layers

#### 1. Content Security Policy

```
Default Manifest V3 CSP (no overrides):
- script-src 'self'
- object-src 'none'
- No eval(), no inline scripts, no remote code
```

#### 2. Input Validation (GIF Picker)

**URL Whitelist:**

```javascript
const ALLOWED_HOSTS = [
  "giphy.com",
  "media.giphy.com",
  "media0.giphy.com",
  // ... media1-4.giphy.com
];

function isValidGifUrl(url) {
  const parsed = new URL(url); // Throws if invalid
  return ALLOWED_HOSTS.some(
    (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
  );
}
```

**Why Whitelist Over Blacklist?** Blacklists can be bypassed (`evil.giphy.com.evil.com`). Whitelist explicitly allows only known-good domains.

**Markdown Sanitization:**

```javascript
function escapeMarkdown(text) {
  return text.replace(/[[\]()]/g, "\\$&");
}

// Before: "Title with [link](http://evil.com)"
// After:  "Title with \[link\]\(http://evil.com\)"
```

**Why These Characters?** Brackets and parentheses are markdown syntax. Escaping prevents injecting malicious links.

#### 3. API Proxy (Cloudflare Worker)

**Direct Giphy API Call (Insecure):**

```javascript
// ✗ API key exposed in extension source
fetch(`https://api.giphy.com/v1/gifs/search?api_key=SECRET&q=${query}`);
```

**Proxied Through Worker (Secure):**

```javascript
// ✓ API key stored in Cloudflare Worker environment variable
fetch(`https://github-gifs.aldilaff6545.workers.dev?search=${query}`);
```

**Worker Responsibilities:**

- Store API key securely (not in client code)
- Rate limit requests (prevent abuse)
- Validate responses (filter inappropriate content if needed)
- Add CORS headers (allow extension origin)

#### 4. Content Security Policy Bypass (GIF Picker)

GitHub's CSP blocks external images from giphy.com. The extension bypasses this via service worker/background script proxy:

```javascript
// Background (Service Worker / Background Scripts) intercepts FETCH_IMAGE messages
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action !== MESSAGE_ACTIONS.FETCH_IMAGE) return false;

  if (!isAllowedImageUrl(message.url)) {
    sendResponse({ error: "URL not allowed" });
    return true;
  }

  fetch(message.url) // Background context can fetch any URL
    .then((response) => response.arrayBuffer())
    .then((buffer) => {
      // Encode as base64 to avoid ~300% JSON overhead
      sendResponse({ data: btoa(binary) });
    })
    .catch((error) => sendResponse({ error: error.message }));
});

// Content Script creates blob URL (allowed by CSP)
const blob = new Blob([atob(response.data)], { type: "image/gif" });
const blobUrl = URL.createObjectURL(blob);
imgEl.src = blobUrl; // CSP allows blob: URLs
```

**Whitelist Validation:** Only `giphy.com` and `giphycdn.com` hostnames allowed (see `isAllowedImageUrl()`). **Browser API:** webextension-polyfill maps browser.runtime to chrome.runtime on Chrome.

#### 5. Permissions Minimization

**Requested Permissions:**

```json
{
  "permissions": ["storage"],
  "host_permissions": ["https://github.com/*", "https://gist.github.com/*"]
}
```

**Not Requested:**

- `tabs`: Don't need tab information
- `activeTab`: Only inject on GitHub, not all tabs
- `webRequest`: Don't intercept network traffic
- `cookies`: Don't access GitHub session
- `<all_urls>`: Limit to GitHub domains only

### Attack Surface Analysis

| Attack Vector            | Risk     | Mitigation                                                                     |
| ------------------------ | -------- | ------------------------------------------------------------------------------ |
| Malicious GIF URL        | Medium   | Service worker validates (giphy/giphycdn only), content script validates again |
| XSS via GIF title        | Medium   | Escape markdown syntax (brackets, parens)                                      |
| MITM on GIF image fetch  | Low      | Service worker enforces HTTPS only                                             |
| MITM on API              | Low      | HTTPS enforced, certificate validation                                         |
| Stale async callbacks    | Low      | renderGeneration counter prevents old results                                  |
| Extension update hijack  | Low      | Chrome Web Store signed updates                                                |
| localStorage poisoning   | Low      | Validate/sanitize on read, graceful fallback                                   |
| chrome.storage quota DoS | Very Low | We use <1% of quota                                                            |

## Performance Architecture

### Bundle Optimization

**Entry Points:** 2 (content, popup)
**Output:** IIFE format (no global pollution)
**Minification:** Production only (dev uses unminified for debugging)

**Current Sizes:**

- content/main.js: ~15KB minified
- popup/popup.js: ~3KB minified
- Total CSS: ~8KB uncompressed

**Why Not Code Splitting?** Extension is small enough (<50KB total). Code splitting overhead would exceed benefits.

### Runtime Optimization

#### Lazy Initialization

```javascript
// ✓ Features only activate when enabled
for (const [key, feature] of Object.entries(features)) {
  if (settings[key]) {
    feature.enable(); // Conditional activation
  }
}

// ✗ All features initialize regardless of settings
features.forEach((feature) => feature.initialize());
```

#### Debounced DOM Processing

```javascript
// ✓ Batch multiple mutations into single process
this.observer = new MutationObserver(() => {
  clearTimeout(this.timer);
  this.timer = setTimeout(() => this.process(), 100);
});

// ✗ Process on every mutation (expensive)
this.observer = new MutationObserver(() => this.process());
```

#### Event Delegation

```javascript
// ✓ One listener for all current + future elements
document.body.addEventListener("click", handler);

// ✗ N listeners for N elements (memory leak on SPA nav)
elements.forEach((el) => el.addEventListener("click", handler));
```

#### Cached Settings

```javascript
let cachedSettings = null;

export async function getSettings() {
  if (cachedSettings) return cachedSettings; // ← Cache hit

  const result = await chrome.storage.sync.get(STORAGE_KEYS.SETTINGS);
  cachedSettings = { ...SETTINGS_DEFAULTS, ...result.settings };
  return cachedSettings;
}
```

**Why Cache?** chrome.storage API is async and relatively slow. Cache prevents repeated reads on every feature toggle.

### Memory Management

#### Cleanup on disable()

```javascript
disable() {
  // Remove listeners
  document.removeEventListener("keydown", this.boundHandler);
  this.boundHandler = null; // ← Prevent memory leak

  // Disconnect observer
  this.observer?.disconnect();
  this.observer = null;

  // Remove injected DOM
  this.modal?.remove();
  this.modal = null;

  // Clear timers
  clearTimeout(this.debounceTimer);
}
```

**Why Nullify?** Breaking references allows garbage collection. Especially important in long-lived tabs.

## Error Handling Strategy

### Principle: Fail Gracefully

**User-Facing Errors:**

```javascript
// API failure → Show message, don't crash
try {
  const gifs = await fetchGifs(query);
  renderResults(gifs);
} catch (error) {
  console.error("[GitHub Flex] API failed:", error);
  showError("Failed to load GIFs. Please try again.");
}
```

**Internal Errors:**

```javascript
// State corruption → Fallback to defaults
try {
  const state = JSON.parse(localStorage.getItem(KEY));
  this.state = state;
} catch (error) {
  console.error("[GitHub Flex] Corrupt state:", error);
  this.state = DEFAULT_STATE;
}
```

**No Uncaught Exceptions:** Every async operation wrapped in try/catch. Extension should never crash GitHub page.

### Logging Strategy

**Format:** `[GitHub Flex] {message}`
**Levels:**

- `console.log`: Successful initialization
- `console.warn`: Non-critical issues (feature disabled due to missing DOM)
- `console.error`: Failures that affect functionality

**No Telemetry:** All errors logged locally only. No data sent to external services.

## Build Architecture

### esbuild Pipeline (Dual-Browser)

```
Source Files (src/)
        ↓
    [esbuild for both browsers]
        ├─► Chrome build (target: chrome88)
        │   ├─► Bundle: src/content/main.js → dist/chrome/content/main.js
        │   ├─► Bundle: src/popup/popup.js → dist/chrome/popup/popup.js
        │   └─► Manifest: background.service_worker
        │
        └─► Firefox build (target: firefox140)
            ├─► Bundle: src/content/main.js → dist/firefox/content/main.js
            ├─► Bundle: src/popup/popup.js → dist/firefox/popup/popup.js
            └─► Manifest: background.scripts (array) + browser_specific_settings
        ↓
Static Files (copy to both dist/chrome/ and dist/firefox/)
        ├─► src/popup/popup.html → dist/{chrome,firefox}/popup/popup.html
        ├─► src/popup/popup.css → dist/{chrome,firefox}/popup/popup.css
        ├─► src/content/styles/*.css → dist/{chrome,firefox}/content/styles/*.css
        ├─► src/background/service-worker.js → dist/{chrome,firefox}/background/service-worker.js
        ├─► icons/* → dist/{chrome,firefox}/icons/*
        └─► _locales/{en,ja,vi}/* → dist/{chrome,firefox}/_locales/{en,ja,vi}/*
        ↓
Manifest Processing (browser-specific)
        ├─► Chrome: Read manifest.json → Modify for Chrome 88+ → Write dist/chrome/manifest.json
        └─► Firefox: Read manifest.json → Modify for Firefox 142+ + gecko settings → Write dist/firefox/manifest.json
        ↓
    dist/chrome/ and dist/firefox/ (ready to load in respective browsers)
```

**Build Commands:**

- `pnpm build` - Build both Chrome and Firefox
- `pnpm build:chrome` - Chrome only
- `pnpm build:firefox` - Firefox only

### Watch Mode

```bash
pnpm dev  # Starts file watcher for both browsers (unminified)
```

**Watched Paths:**

- `src/**/*`
- `manifest.json`
- `scripts/build.js` (rebuild on build script change)

**Debouncing:** 100ms delay after last file change before rebuild.

**Output:** Watches rebuild both dist/chrome/ and dist/firefox/ simultaneously.

**Hot Reload:** Manual (reload extension in chrome://extensions/ or about:debugging, or refresh GitHub page).

## Testing Architecture

### Test Framework

**Runner:** Vitest (Vite-based, fast)
**Coverage:** @vitest/coverage-v8 (Istanbul-compatible)

### Test Structure

```
src/features/gif-picker.js
src/features/gif-picker.test.js  ← Colocated tests
```

**Why Colocated?** Easier to find tests, encourages writing them, clear ownership.

### Test Patterns

**Unit Tests (current priority):**

- Storage utilities (`getSettings`, `saveSettings`)
- URL validation (`isValidGifUrl`)
- Markdown sanitization (`escapeMarkdown`)
- Vietnamese normalization (`normalizeVietnamese`)

**Integration Tests (future):**

- Feature enable/disable lifecycle
- MutationObserver behavior
- Event delegation

**E2E Tests (out of scope for v1):**

- Selenium/Puppeteer on actual GitHub pages
- Too brittle (GitHub DOM changes frequently)

## Deployment Architecture

### Distribution

**Chrome Web Store:** <https://chromewebstore.google.com/detail/github-flex/iechckkdnjmdnpbdohhnmojofcbfnemc>
**Firefox Add-ons:** <https://addons.mozilla.org/en-US/firefox/addon/github-flex/>

#### From Source (Sideload)

1. Build: `pnpm build`
2. Chrome: `chrome://extensions/` → Enable Developer mode → Load unpacked → select `dist/chrome/`
3. Firefox: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → select file in `dist/firefox/`

### Version Management

**Semantic Versioning:**

- MAJOR: Breaking changes (manifest updates, feature removal)
- MINOR: New features (new enhancement)
- PATCH: Bug fixes (no new functionality)

**Example:**

- `1.0.0`: Initial release
- `1.1.0`: Add new feature (e.g., code folding)
- `1.0.1`: Fix GIF picker bug

## Scalability Considerations

### Current Constraints

**Not Issues Yet (v1.0):**

- Performance on pages with >100 tables
- Memory usage in tabs open for >1 hour
- API rate limits (Cloudflare Worker has limits)

### Future Scaling Strategies

**If Performance Degrades:**

1. **Intersection Observer:** Only process visible tables, lazy-load others
2. **Virtual Scrolling:** For GIF picker results (>100 GIFs)
3. **Throttled Observers:** Increase debounce delay on large pages

**If API Limits Hit:**

1. **Client-Side Caching:** Cache GIF search results (localStorage)
2. **Request Batching:** Send fewer, larger requests
3. **CDN:** Host popular GIFs directly (avoid API calls)

## Extension Lifecycle

### Installation Flow

```
User installs extension (from Chrome Web Store or Firefox Add-ons)
        ↓
Browser (Chrome/Firefox) extracts dist/{chrome,firefox}/ contents
        ↓
Validates manifest.json
        ↓
Registers content scripts, background context, popup
        ↓
Grants permissions (storage, github.com hosts)
        ↓
Background fires: browser.runtime.onInstalled
        ↓
Logs: "[GitHub Flex] Extension installed"
        ↓
User navigates to github.com
        ↓
Browser injects: dist/{chrome,firefox}/content/main.js at document_idle
        ↓
Content script initializes features via webextension-polyfill
```

### Update Flow

```
Browser detects new version in store (Chrome Web Store / Firefox Add-ons)
        ↓
Downloads new dist/{chrome,firefox}/
        ↓
Background fires: browser.runtime.onInstalled (reason: "update")
        ↓
Reloads extension (all tabs reload content scripts on next navigation)
        ↓
Users see new features/fixes without manual action
```

### Uninstallation

```
User removes extension (from Chrome/Firefox)
        ↓
Browser removes all extension files
        ↓
Clears browser.storage.sync data (settings lost)
        ↓
localStorage data persists (ghflex-* keys remain on GitHub.com)
        ↓
No cleanup needed (pure client-side, no server state)
```

## Website Architecture

### Landing Page (Astro)

**URL:** https://github-flex.ohnice.app
**Framework:** Astro 5.x + Tailwind CSS 4.x
**Hosting:** GitHub Pages

```
┌──────────────────────────────────────────────────────────────┐
│                    Landing Page (SSG)                        │
│                                                              │
│  ┌────────────┐  ┌─────────────┐  ┌───────────────────────┐  │
│  │   Header   │  │   i18n      │  │   Theme Toggle        │  │
│  │ (nav/logo) │  │ (EN/JA/VI)  │  │ (dark/light)          │  │
│  └────────────┘  └─────────────┘  └───────────────────────┘  │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │                    LandingPage                         │  │
│  │  • Hero (install buttons)                              │  │
│  │  • Features (5 feature cards)                          │  │
│  │  • Screenshots (extension demo)                        │  │
│  │  • How It Works (3 steps)                              │  │
│  │  • FAQ (accordion)                                     │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │                     Footer                             │  │
│  │  • CTA (Chrome/Firefox buttons)                        │  │
│  │  • Links (Product, Resources, Install)                 │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### i18n Architecture

**Pattern:** Static route per locale (no runtime negotiation)

```
/           → English (default)
/ja/        → Japanese
/vi/        → Vietnamese
```

**Translation Flow:**
```
pages/index.astro
  └── imports useTranslations('en')
        └── returns t object with nested keys
              └── t.header.features → "Features"

pages/ja/index.astro
  └── imports useTranslations('ja')
        └── t.header.features → "機能"
```

**File Structure:**
- `i18n/translations.ts` - All locale strings (EN/JA/VI)
- `i18n/utils.ts` - `useTranslations(locale)` helper
- `constants.ts` - Shared URLs (Chrome Store, Firefox, GitHub)

### Build & Deploy

**Commands:**
```bash
cd website
pnpm install     # Install dependencies
pnpm dev         # Dev server (localhost:4321)
pnpm build       # SSG build → dist/
pnpm preview     # Preview production build
```

**CI/CD:** GitHub Actions → GitHub Pages
- Trigger: Push to `main` branch
- Build: `pnpm build` in `website/` directory
- Output: Static HTML to GitHub Pages

## Monitoring & Observability

### No Built-In Telemetry

**Privacy First:** Zero data collection, no analytics, no tracking.

**Debugging:**

- Users check: Browser console (F12 on GitHub page)
- Logs prefixed: `[GitHub Flex]`
- Errors logged: console.error with stack traces

**Issue Reporting:**

- GitHub Issues: <https://github.com/lamngockhuong/github-flex/issues>
- Include: Browser version, console logs, reproduction steps

## Future Architecture Enhancements

### Planned (v1.1)

- **Configurable Shortcuts:** Allow users to customize keyboard shortcuts
- **Settings Export/Import:** JSON file for sharing configurations
- **Performance Dashboard:** Show memory/CPU usage in popup

### Considered (v2.0)

- **GitHub Enterprise:** Add host_permissions for custom domains
- **Theme Sync:** Detect GitHub theme (light/dark) and adjust extension styles
- **More Locales:** Expand language support beyond English, Japanese, and Vietnamese

### Out of Scope

- **Backend Services:** Extension remains fully client-side
- **GitHub API Integration:** DOM manipulation only, no authenticated requests
- **Mobile Support:** Chrome Android doesn't support extensions
