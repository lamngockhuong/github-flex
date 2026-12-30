// Capture the before and after states used by the promo video, from live GitHub.
// Needs the test browser from .claude/skills/github-live-test (launch-browser.mjs).
// Usage: node scripts/promo/video/capture.mjs [scene...]   then: node scripts/promo/video/render.mjs out.mp4
import fs from "node:fs";
import path from "node:path";
import {
  connect,
  extensionWorker,
  gotoSettled,
  withPage,
} from "../../../.claude/skills/github-live-test/scripts/browser-lib.mjs";
import { RAW_DIR } from "../layout.mjs";

const OUT = path.join(RAW_DIR, "video");
fs.mkdirSync(OUT, { recursive: true });
const DEMO = "https://github.com/lamngockhuong/github-flex-demo",
  T = { timeout: 15000 };
const { context } = await connect();
const size = async (s, w, h) => {
  s.w = w;
  s.h = h;
  await s.cdp.send("Emulation.setDeviceMetricsOverride", {
    width: w,
    height: h,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await s.page.waitForTimeout(900);
};
const snap = async (s, n) => {
  const [x, y] = await s.page.evaluate(() => [scrollX, scrollY]);
  const { data } = await s.cdp.send("Page.captureScreenshot", {
    format: "png",
    clip: { x, y, width: s.w, height: s.h, scale: 1 },
  });
  fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(data, "base64"));
};
const rect = async (s, n, l) => {
  const b = await l.first().boundingBox();
  s.r[n] =
    b &&
    [b.x / s.w, b.y / s.h, b.width / s.w, b.height / s.h].map(
      (v) => +v.toFixed(4),
    );
};
const open = async (s, u, w, h) => {
  await gotoSettled(s.page, u);
  await size(s, w, h);
  await s.page.evaluate(() => {
    document.documentElement.dataset.colorMode = "light";
    document.documentElement.dataset.lightTheme = "light";
  });
  await s.page.evaluate(() => {
    for (const el of document.querySelectorAll("a, button, summary")) {
      const l = el.textContent + " " + (el.getAttribute("aria-label") || "");
      if (
        el.getBoundingClientRect().top < 220 &&
        /\b(star|unstar|starred|fork|watch|unwatch|sponsor)\b/i.test(l)
      )
        (el.closest("li") || el).style.visibility = "hidden";
    }
    for (const el of document.querySelectorAll("main div")) {
      const t = el.textContent.trim();
      if (t.length < 40 && /\d\s*(stars?|watching|forks?)\b/.test(t))
        el.style.display = "none";
    }
  });
};
const toggle = async (s, b, a, on, want) => {
  const is = (await b.getAttribute(a, T)) === on;
  if (is !== want) {
    await b.click(T);
    await s.page.waitForTimeout(900);
  }
  return is;
};
const wide = async (s, on) => {
  await s.page.evaluate(
    (o) =>
      document.documentElement.classList.toggle(
        "ghflex-wide-layout-disabled",
        o,
      ),
    !on,
  );
  await s.page.waitForTimeout(700);
};
const W = 1520,
  H = 855;
const scenes = {
  async wide(s) {
    await open(s, "https://github.com/lamngockhuong/github-flex", 1760, 990);
    await wide(s, false);
    await snap(s, "wide-before");
    await wide(s, true);
    await snap(s, "wide-after");
  },
  async table(s) {
    await open(s, DEMO + "/blob/main/README.md", W, H);
    const w = s.page.locator(".ghflex-table-wrapper").first();
    await w.waitFor(T);
    await w.scrollIntoViewIfNeeded();
    await w.hover();
    const b = w.locator('button[title="Expand"], button[title="Collapse"]');
    const was = await toggle(s, b, "title", "Collapse", false);
    try {
      await w.hover();
      await snap(s, "table-before");
      await rect(s, "tableBtn", b);
      await rect(s, "table", w);
      await toggle(s, b, "title", "Collapse", true);
      await w.hover();
      await snap(s, "table-after");
      await rect(s, "tableAfter", w);
    } finally {
      await toggle(s, b, "title", "Collapse", was);
    }
  },
  async side(s) {
    await open(s, DEMO + "/issues/1", W, H);
    const b = s.page.locator("#ghflex-sidebar-toggle");
    const was = await toggle(s, b, "aria-label", "Show sidebar", false);
    try {
      await snap(s, "side-before");
      await rect(s, "sideBtn", b);
      await toggle(s, b, "aria-label", "Show sidebar", true);
      await snap(s, "side-after");
    } finally {
      await toggle(s, b, "aria-label", "Show sidebar", was);
    }
  },
  async light(s) {
    await open(s, DEMO + "/issues/1", W, H);
    const i = s.page.locator("img.ghflex-lightbox-trigger").first();
    await i.scrollIntoViewIfNeeded();
    await s.page.waitForTimeout(900);
    await i.hover();
    await snap(s, "light-before");
    await rect(s, "img", i);
    await i.click(T);
    await s.page.waitForTimeout(1200);
    await snap(s, "light-after");
    const z = s.page.locator('[class*="ghflex-lightbox"] button');
    s.r.lightBtns = await z.evaluateAll((a) =>
      a.map((b) => [
        b.title || b.ariaLabel || b.textContent,
        b.className,
        b.getBoundingClientRect().x / innerWidth,
        b.getBoundingClientRect().y / innerHeight,
        b.getBoundingClientRect().width / innerWidth,
      ]),
    );
  },
  async gif(s) {
    await open(s, DEMO + "/issues/1", W, H);
    const b = s.page.locator(".ghflex-gif-btn").last();
    await b.scrollIntoViewIfNeeded(T);
    await s.page.waitForTimeout(900);
    await snap(s, "gif-before");
    await rect(s, "gifBtn", b);
    await b.click(T);
    await s.page
      .locator(".ghflex-gif-item, .ghflex-gif-empty")
      .first()
      .waitFor(T);
    await s.page.evaluate(() => {
      for (const e of document.querySelector(".ghflex-gif-content").children)
        e.dataset.trending = "true";
    });
    const q = s.page.locator(".ghflex-gif-search-input");
    await rect(s, "gifInput", q);
    await q.fill("cat");
    await s.page.waitForFunction(
      () => {
        const i = [
          ...document.querySelectorAll(
            ".ghflex-gif-item:not([data-trending]) img",
          ),
        ];
        return (
          i.length && i.slice(0, 9).every((x) => x.src.startsWith("blob:"))
        );
      },
      null,
      T,
    );
    await s.page.waitForTimeout(1000);
    await snap(s, "gif-after");
  },
  async edit(s) {
    await open(s, DEMO + "/issues/1", W, H);
    const e = s.page.locator('button:has-text("edited")').first();
    await snap(s, "edit-page");
    await rect(s, "editedBtn", e);
    await e.click(T);
    const m = s.page.getByRole("menuitem").first();
    await m.waitFor(T);
    await s.page.waitForTimeout(500);
    await snap(s, "edit-menu");
    await rect(s, "editItem", m);
    await m.click(T);
    const n = s.page.locator("#ghflex-eh-enhance-btn");
    await n.waitFor(T);
    await s.page.waitForTimeout(700);
    await rect(s, "enhance", n);
    await snap(s, "edit-native");
    await n.click(T);
    await s.page.locator(".ghflex-eh-body").waitFor(T);
    await s.page.waitForTimeout(700);
    await snap(s, "edit-split");
    for (const v of ["Split", "Unified", "Preview"])
      await rect(
        s,
        "eh" + v,
        s.page
          .getByRole("button", { name: v, exact: true })
          .or(s.page.locator(".ghflex-eh-modal button", { hasText: v })),
      );
    for (const v of ["Preview"]) {
      await s.page
        .locator("button", { hasText: new RegExp("^\\s*" + v + "\\s*$") })
        .last()
        .click(T);
      await s.page.waitForTimeout(600);
      await snap(s, "edit-" + v.toLowerCase());
    }
  },
  async popup(s) {
    const w = await extensionWorker(context);
    await s.page.goto(
      await w.evaluate(() =>
        chrome.runtime.getURL(
          chrome.runtime.getManifest().action.default_popup,
        ),
      ),
    );
    await s.cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 320,
      height: 600,
      deviceScaleFactor: 4,
      mobile: false,
    });
    await s.page.evaluate(() => {
      document.getElementById("promo").hidden = true;
    });
    await s.page.waitForTimeout(700);
    const b = await s.page.locator(".container").boundingBox();
    s.w = 320;
    s.h = Math.round(b.height);
    s.r.popupH = s.h;
    s.r.toggles = await s.page.evaluate(
      (h) =>
        [...document.querySelectorAll("input[type=checkbox]")].map((i) => {
          const r = i.parentElement.getBoundingClientRect();
          return [i.id, r.x / 320, r.y / h, r.width / 320, r.height / h];
        }),
      s.h,
    );
    await snap(s, "popup-on");
    await s.page.evaluate(() => {
      for (const i of document.querySelectorAll("input[type=checkbox]"))
        i.checked = false;
    });
    await s.page.waitForTimeout(700);
    await snap(s, "popup-off");
  },
};
scenes.zoom = async (s) => {
  await open(s, DEMO + "/issues/1", W, H);
  const i = s.page.locator("img.ghflex-lightbox-trigger").first();
  await i.scrollIntoViewIfNeeded();
  await i.click(T);
  await s.page.waitForTimeout(1000);
  const z = s.page.locator('.ghflex-lightbox-btn[title^="Zoom In"]');
  for (let n = 1; n <= 2; n++) {
    await z.click(T);
    await s.page.waitForTimeout(500);
    await snap(s, "light-z" + n);
  }
};
const names = process.argv.slice(2);
const pick = names.length ? names : Object.keys(scenes);
const shoot = (n) =>
  withPage(context, async (page) => {
    const s = { page, cdp: await context.newCDPSession(page), r: {} };
    try {
      await scenes[n](s);
    } finally {
      fs.writeFileSync(`${OUT}/${n}.json`, JSON.stringify(s.r));
    }
  });
// Every page shares the stored sidebar state, so the scene that hides the sidebar runs after the others.
const groups = [
  pick.filter((n) => n !== "side"),
  pick.filter((n) => n === "side"),
];
let failed = false;
for (const group of groups) {
  const res = await Promise.allSettled(group.map(shoot));
  res.forEach((r, i) => {
    failed ||= r.status === "rejected";
    console.log(
      group[i],
      r.status === "fulfilled" ? "ok" : String(r.reason).slice(0, 300),
    );
  });
}
process.exit(failed ? 1 : 0);
