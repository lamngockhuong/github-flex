// Capture raw 2x screenshots of every feature on live GitHub (light theme).
// Needs the test browser from .claude/skills/github-live-test (launch-browser.mjs).
// Usage: node scripts/promo/capture.mjs [scene...]   then: node scripts/promo/compose.mjs
import fs from "node:fs";
import {
  connect,
  extensionWorker,
  gotoSettled,
  withPage,
} from "../../.claude/skills/github-live-test/scripts/browser-lib.mjs";
import { PANELS, RAW_DIR } from "./layout.mjs";

const REPO = "https://github.com/lamngockhuong/github-flex";
const DEMO = "https://github.com/lamngockhuong/github-flex-demo";
const WAIT = { timeout: 15000 };
const SCALE = 2;

const pause = (page, ms = 700) => page.waitForTimeout(ms);
const topOf = async (locator) =>
  Math.round((await locator.first().boundingBox()).y);

async function resize(shot, width, height) {
  await shot.cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: SCALE,
    mobile: false,
  });
  await pause(shot.page);
}

// page.screenshot() resets the 2x override, so capture over raw CDP.
// CDP clips are relative to the document, our boxes to the viewport.
async function save(shot, name, { x = 0, y = 0, width, height }) {
  const scroll = await shot.page.evaluate(() => [scrollX, scrollY]);
  const { data } = await shot.cdp.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: x + scroll[0], y: y + scroll[1], width, height, scale: 1 },
  });
  shot.files[`${name}.png`] = Buffer.from(data, "base64");
}

const heightFor = (panel, width) =>
  Math.ceil((panel.height * width) / panel.width);

async function open(shot, url, width, height) {
  await gotoSettled(shot.page, url);
  await resize(shot, width, height);
  await shot.page.evaluate(() => {
    document.documentElement.dataset.colorMode = "light";
    document.documentElement.dataset.lightTheme = "light";
  });
}

const setWide = (page, on) =>
  page.evaluate(
    (off) =>
      document.documentElement.classList.toggle(
        "ghflex-wide-layout-disabled",
        off,
      ),
    !on,
  );

// Star, fork and watch counts go stale, so leave them out of the images.
const hideRepoCounts = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll("a, button, summary")) {
      const label = `${el.textContent} ${el.getAttribute("aria-label") || ""}`;
      if (
        el.getBoundingClientRect().top < 220 &&
        /\b(star|unstar|starred|fork|watch|unwatch|sponsor)\b/i.test(label)
      ) {
        (el.closest("li") || el).style.visibility = "hidden";
      }
    }
    for (const el of document.querySelectorAll("main div")) {
      const text = el.textContent.trim();
      if (text.length < 40 && /\d\s*(stars?|watching|forks?)\b/.test(text)) {
        el.style.display = "none";
      }
    }
  });

// Click a persisted toggle only when it is not in the wanted state yet, so a
// state left over from an earlier session cannot swap Before and After.
async function setToggle(page, button, attribute, onLabel, on) {
  const isOn = (await button.getAttribute(attribute, WAIT)) === onLabel;
  if (isOn !== on) {
    await button.click(WAIT);
    await pause(page, 1000);
  }
  return isOn;
}

const scenes = {
  async "wide-layout"(shot) {
    const width = 1720;
    await open(shot, REPO, width, 1000);
    await hideRepoCounts(shot.page);
    const y = await topOf(
      shot.page.locator("#ui-service-main-content, .application-main"),
    );
    const clip = { y, width, height: heightFor(PANELS.half, width) };
    await setWide(shot.page, false);
    await pause(shot.page);
    // Edges of the capped content, used to mark the wasted margins.
    const edges = await shot.page.evaluate((top) => {
      const rects = [
        ...document.querySelectorAll("main table, main h2, main a"),
      ]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 40 && r.height > 8 && r.top > top);
      return {
        left: Math.min(...rects.map((r) => r.left)) / innerWidth,
        right: Math.max(...rects.map((r) => r.right)) / innerWidth,
      };
    }, y);
    shot.files["wide-layout.json"] = JSON.stringify(edges);
    await save(shot, "wide-layout-before", clip);
    await setWide(shot.page, true);
    await pause(shot.page);
    await save(shot, "wide-layout-after", clip);
    await resize(shot, 1400, 1000);
    // The resize re-renders the sidebar.
    await hideRepoCounts(shot.page);
    const visible = await shot.page.locator("main").first().innerText();
    if (/\d\s+(stars?|watching|forks?)\b/.test(visible)) {
      throw new Error("Repo counts are still visible");
    }
    await save(shot, "repo", { y, width: 1400, height: 870 });
  },

  async "table-expand"(shot) {
    const { page } = shot;
    const width = 1500;
    await open(shot, `${DEMO}/blob/main/README.md`, width, 1000);
    const wrapper = page.locator(".ghflex-table-wrapper").first();
    await wrapper.waitFor(WAIT);
    await wrapper.hover();
    // Crop to the table, with a margin that keeps the feature's buttons.
    const box = await wrapper.boundingBox();
    const clip = {
      x: Math.round(box.x) - 24,
      y: Math.round(box.y) - 80,
      width: Math.round(box.width) + 48,
    };
    clip.height = heightFor(PANELS.half, clip.width);
    const button = wrapper.locator(
      'button[title="Expand"], button[title="Collapse"]',
    );
    const setExpanded = (on) =>
      setToggle(page, button, "title", "Collapse", on);
    const wasExpanded = await setExpanded(false);
    try {
      await save(shot, "table-expand-before", clip);
      await setExpanded(true);
      await save(shot, "table-expand-after", clip);
    } finally {
      await setExpanded(wasExpanded);
    }
  },

  async "edit-history"(shot) {
    const { page } = shot;
    const width = 1400;
    const height = heightFor(PANELS.full, width);
    await open(shot, `${DEMO}/issues/1`, width, height);
    await page.locator('button:has-text("edited")').first().click(WAIT);
    await page.getByRole("menuitem").first().click(WAIT);
    await page.locator("#ghflex-eh-enhance-btn").click(WAIT);
    await page.locator(".ghflex-eh-body").waitFor(WAIT);
    await pause(page);
    await save(shot, "edit-history", { width, height });
  },

  async lightbox(shot) {
    const { page } = shot;
    const width = 1400;
    const height = heightFor(PANELS.full, width);
    await open(shot, `${DEMO}/issues/1`, width, height);
    await page.locator("img.ghflex-lightbox-trigger").first().click(WAIT);
    await pause(page, 1200);
    await save(shot, "lightbox", { width, height });
  },

  async "gif-picker"(shot) {
    const { page } = shot;
    const width = 1400;
    const height = heightFor(PANELS.full, width);
    await open(shot, `${DEMO}/issues/1`, width, height);
    const button = page.locator(".ghflex-gif-btn").last();
    await button.scrollIntoViewIfNeeded(WAIT);
    await button.click(WAIT);
    // The dialog opens with trending GIFs. Let them render first and mark them,
    // so the wait below only accepts the results of the search.
    await page
      .locator(".ghflex-gif-item, .ghflex-gif-empty")
      .first()
      .waitFor(WAIT);
    await page.evaluate(() => {
      for (const el of document.querySelector(".ghflex-gif-content").children) {
        el.dataset.trending = "true";
      }
    });
    await page.locator(".ghflex-gif-search-input").fill("cat");
    await page.waitForFunction(
      () => {
        const items = [
          ...document.querySelectorAll(
            ".ghflex-gif-item:not([data-trending]) img",
          ),
        ];
        return (
          items.length > 0 &&
          items.slice(0, 9).every((img) => img.src.startsWith("blob:"))
        );
      },
      null,
      WAIT,
    );
    await pause(page, 1000);
    await save(shot, "gif-picker", { width, height });
  },

  async "sidebar-toggle"(shot) {
    const { page } = shot;
    const width = 1400;
    await open(shot, `${DEMO}/issues/1`, width, 900);
    const y = (await topOf(page.locator("main h1"))) - 24;
    const height = heightFor(PANELS.half, width);
    await resize(shot, width, y + height);
    const clip = { y, width, height };
    const toggle = page.locator("#ghflex-sidebar-toggle");
    const setHidden = (on) =>
      setToggle(page, toggle, "aria-label", "Show sidebar", on);
    const wasHidden = await setHidden(false);
    try {
      await save(shot, "sidebar-toggle-before", clip);
      await setHidden(true);
      await save(shot, "sidebar-toggle-after", clip);
    } finally {
      await setHidden(wasHidden);
    }
  },

  async popup(shot, context) {
    const { page } = shot;
    const worker = await extensionWorker(context);
    const url = await worker.evaluate(() =>
      chrome.runtime.getURL(chrome.runtime.getManifest().action.default_popup),
    );
    await page.goto(url);
    await resize(shot, 320, 600);
    // Same state as after the user dismisses the "More from the author" card.
    await page.evaluate(() => {
      document.getElementById("promo").hidden = true;
    });
    await pause(page);
    const box = await page.locator(".container").boundingBox();
    await save(shot, "popup", { width: 320, height: Math.round(box.height) });
  },
};

const names = process.argv.slice(2);
fs.mkdirSync(RAW_DIR, { recursive: true });
const { context } = await connect();
const run = (name) =>
  withPage(context, async (page) => {
    const cdp = await context.newCDPSession(page);
    const shot = { page, cdp, files: {} };
    await scenes[name](shot, context);
    // Write only when the whole scene worked, so a failure cannot leave a mix
    // of new and old captures.
    for (const [file, data] of Object.entries(shot.files)) {
      fs.writeFileSync(`${RAW_DIR}/${file}`, data);
    }
  });
const selected = names.length ? names : Object.keys(scenes);
const results = await Promise.allSettled(selected.map(run));
results.forEach((r, i) => {
  console.log(`${selected[i]}: ${r.status === "fulfilled" ? "ok" : r.reason}`);
});
process.exit(results.some((r) => r.status === "rejected") ? 1 : 0);
