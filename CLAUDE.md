# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

GitHub Flex is a cross-browser Manifest V3 extension (Chrome & Firefox) that enhances GitHub's interface with features like wide layout, table expansion, image lightbox, GIF picker, sidebar toggle, and edit history diff viewer. Uses webextension-polyfill for cross-browser API compatibility.

## Commands

```bash
pnpm install          # Install dependencies
pnpm dev              # Build with watch mode (unminified, both browsers)
pnpm build            # Production build (minified to dist/chrome/ and dist/firefox/)
pnpm build:chrome     # Build Chrome only
pnpm build:firefox    # Build Firefox only
pnpm lint             # Check linting with Biome
pnpm lint:firefox     # Lint Firefox build with web-ext
pnpm lint:fix         # Auto-fix linting issues
pnpm test             # Run tests
pnpm test:watch       # Run tests in watch mode

# Screenshots for the stores, website and READMEs (real captures from live GitHub)
# Needs cwebp and the test browser from the github-live-test skill
# capture: raw captures → scripts/promo/raw/ (gitignored)
# compose: → assets/store-*.png (gitignored), website/public/
node scripts/promo/capture.mjs && node scripts/promo/compose.mjs

# Promo video (60 s, 1080p60). Needs ffmpeg; edit text and timing in scripts/promo/video/timeline.js
# capture: test browser → scripts/promo/raw/video/ (gitignored)
node scripts/promo/video/capture.mjs && node scripts/promo/video/render.mjs assets/promo-video-1920x1080.mp4
# Sound only, without redrawing the picture (music: scripts/promo/video/soundtrack.m4a, already cut to the beat grid;
# effects: the cue list in scripts/promo/video/effects.mjs)
node scripts/promo/video/render.mjs --sound in.mp4 out.mp4

# Website (landing page)
cd website
pnpm install          # Install website dependencies
pnpm dev              # Dev server at localhost:4321
pnpm build            # Production build → dist/
pnpm preview          # Preview production build
```

## Loading the Extension

### Chrome

1. Run `pnpm build:chrome`
2. Open `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" → select the `dist/chrome/` folder

### Firefox

1. Run `pnpm build:firefox`
2. Open `about:debugging#/runtime/this-firefox`
3. Click "Load Temporary Add-on"
4. Select any file in the `dist/firefox/` folder (e.g., `manifest.json`)

## Testing Against Live GitHub

Features break when GitHub changes its DOM, which unit tests cannot see. To debug or verify a
content-script fix on real github.com, use the `github-live-test` skill
(`.claude/skills/github-live-test/`): it drives a logged-in Playwright Chromium with `dist/chrome` loaded.

## Architecture

### Extension Structure

- **Content Script** (`src/content/main.js`): Entry point injected into GitHub pages. Loads settings and initializes enabled features.
- **Service Worker / Background Script** (`src/background/service-worker.js`): Background script for install/update events (service_worker in Chrome, scripts in Firefox).
- **Popup** (`src/popup/`): Settings UI with toggle switches for each feature.
- **Shared** (`src/shared/`): Constants, storage utilities, and icons shared across contexts.

### Feature Pattern

Each feature in `src/content/features/` follows this interface:

```javascript
export const featureName = {
  enabled: false,
  enable() {
    /* inject styles, add listeners */
  },
  disable() {
    /* cleanup */
  },
};
```

Features are registered in `main.js` and toggled based on user settings stored in `browser.storage.sync` (webextension-polyfill abstracts chrome._to browser._).

Note: The Edit History feature is split across multiple files (`edit-history.js`, `edit-history-ui.js`, `edit-history-modal.js`, `edit-history-diff.js`, `edit-history-parser.js`, `edit-history-markdown.js`) for modularity. The Table Expand feature uses `table-column-resize.js` as a submodule for drag-to-resize column widths with persistence keyed by header structure.

### Build System

Custom esbuild script (`scripts/build.js`) bundles content script and popup JS to IIFE format targeting Chrome 88+ and Firefox 142+. Produces separate dist folders: `dist/chrome/` and `dist/firefox/` with browser-specific manifest configurations. Use `--chrome`, `--firefox` flags to build single browser, or both by default.

### Key Files

- `manifest.json`: Extension manifest (source, paths updated in dist)
- `src/shared/constants.js`: Default settings, storage keys, CSS IDs
- `src/shared/storage.js`: Cached settings getter/setter with sync storage

### Website (Landing Page)

- **Framework:** Astro 5.x + Tailwind CSS 4.x
- **i18n:** Static routes (`/`, `/ja/`, `/vi/`) with `useTranslations()` helper
- **Components:** `website/src/components/` (Header, Footer, LandingPage, etc.)
- **Hosting:** GitHub Pages at https://github-flex.ohnice.app
- **Constants:** `website/src/constants.ts` (store URLs, GitHub URL)

## Adding a New Feature

1. Create `src/content/features/{name}.js` with enable/disable methods
2. Create `src/content/styles/{name}.css` if needed
3. Add default to `SETTINGS_DEFAULTS` in `src/shared/constants.js`
4. Register in `src/content/main.js` features object
5. Add toggle in `src/popup/popup.html` with matching ID
6. Add key to `SETTING_KEYS` in `src/popup/popup.js`
