// Compose the raw captures into store, website and social images.
// Usage: node scripts/promo/compose.mjs   (after capture.mjs; needs cwebp)
//   assets/store-*.png                 upload these to the stores (gitignored)
//   website/public/screenshots/*.webp  2x, used by the website and the READMEs
//   website/public/og-image.png        social preview
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { HERE, PANELS, RAW_DIR } from "./layout.mjs";

const ROOT = path.resolve(HERE, "../..");
const ASSETS = path.join(ROOT, "assets");
const PUBLIC = path.join(ROOT, "website", "public");

const raw = (name) =>
  `data:image/png;base64,${fs.readFileSync(`${RAW_DIR}/${name}.png`, "base64")}`;
const logo = fs.readFileSync(`${ROOT}/icons/icon-128.svg`, "utf8");
const brand = `<div class="brand">${logo}GitHub Flex</div>`;

function panel(
  size,
  top,
  name,
  { cls = "", tag = "", tagLeft = 50, extra = "" } = {},
) {
  const { width, height } = PANELS[size];
  return `<div class="shot ${cls}" style="top:${top}px;width:${width}px;height:${height}px">
    <img src="${raw(name)}">${extra}${tag && `<span class="tag" style="left:${tagLeft}%">${tag}</span>`}</div>`;
}

const feature = (title, subtitle, panels) => `
  <header><div><h1>${title}</h1><p>${subtitle}</p></div>${brand}</header>${panels}`;

const beforeAfter = (name, options) =>
  panel("half", 134, `${name}-before`, { tag: "Before", ...options }) +
  panel("half", 464, `${name}-after`, {
    cls: "after",
    tag: "After",
    tagLeft: options?.tagLeft,
  });

function wastedSpace() {
  const { left, right } = JSON.parse(
    fs.readFileSync(`${RAW_DIR}/wide-layout.json`, "utf8"),
  );
  const strip = (css) =>
    `<div class="waste" style="${css}">Wasted<br>space</div>`;
  return (
    strip(`left:0;width:${(left - 0.008) * 100}%`) +
    strip(`right:0;left:${(right + 0.008) * 100}%`)
  );
}

const hero = ({ title, sub, popup }) => `
  <div class="hero" style="--title:${title}px;--sub:${sub}px;--popup:${popup}px">
    <div class="text">${brand}<h1>Make GitHub <em>fit your screen</em></h1>
      <p>Wide layout, readable tables, image zoom, GIFs and clear edit diffs</p></div>
    <img class="repo" src="${raw("repo")}"><img class="popup" src="${raw("popup")}">
  </div>`;

const SCREENSHOT = [1280, 800];
// Chrome Web Store accepts 5 screenshots: upload 1 to 5 there, all 7 to Firefox.
const images = [
  ["overview", hero({ title: 60, sub: 23, popup: 600 })],
  [
    "wide-layout",
    feature(
      "Use your whole screen",
      "Wide Layout stretches GitHub to the full width of your browser",
      beforeAfter("wide-layout", { extra: wastedSpace() }),
    ),
  ],
  [
    "table-expand",
    feature(
      "Read wide tables with ease",
      "Table Expand keeps each row on one line. Resize or hide columns, or go fullscreen",
      beforeAfter("table-expand"),
    ),
  ],
  [
    "edit-history",
    feature(
      "See exactly what was edited",
      "Edit History compares comment edits in split, unified or preview mode",
      panel("full", 134, "edit-history"),
    ),
  ],
  [
    "lightbox",
    feature(
      "Zoom into any image",
      "Image Lightbox opens images on the same page, with zoom and pan",
      panel("full", 134, "lightbox"),
    ),
  ],
  [
    "gif-picker",
    feature(
      "Reply with a GIF",
      "GIF Picker searches and inserts GIFs right from the comment box",
      panel("full", 134, "gif-picker"),
    ),
  ],
  [
    "sidebar-toggle",
    feature(
      "Hide the sidebar, keep the focus",
      "Sidebar Toggle gives the space back with one click or Alt+M",
      beforeAfter("sidebar-toggle", { tagLeft: 64 }),
    ),
  ],
];

const browser = await chromium.launch();

async function render(html, [width, height], scale, file) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
  });
  await page.goto(`file://${HERE}/frame.html`);
  await page.evaluate(async (content) => {
    document.body.innerHTML = content;
    await Promise.all([...document.images].map((img) => img.decode()));
  }, html);
  await page.screenshot({ path: file });
  await page.close();
  console.log(path.relative(ROOT, file));
}

async function renderScreenshot([name, html], index) {
  const number = String(index + 1).padStart(2, "0");
  const large = `${RAW_DIR}/${name}@2x.tmp.png`;
  try {
    await Promise.all([
      render(
        html,
        SCREENSHOT,
        1,
        `${ASSETS}/store-${number}-${name}-1280x800.png`,
      ),
      render(html, SCREENSHOT, 2, large),
    ]);
    const webp = `${PUBLIC}/screenshots/${name}.webp`;
    execFileSync("cwebp", [
      "-quiet",
      "-q",
      "84",
      "-sharp_yuv",
      large,
      "-o",
      webp,
    ]);
  } finally {
    fs.rmSync(large, { force: true });
  }
}

try {
  await Promise.all([
    ...images.map(renderScreenshot),
    render(
      `<div class="tile" style="height:100vh"><div>${brand}<p>Make GitHub fit your screen</p></div></div>`,
      [440, 280],
      1,
      `${ASSETS}/store-tile-small-440x280.png`,
    ),
    render(
      hero({ title: 58, sub: 22, popup: 440 }),
      [1400, 560],
      1,
      `${ASSETS}/store-tile-marquee-1400x560.png`,
    ),
    render(
      hero({ title: 54, sub: 22, popup: 500 }),
      [1200, 630],
      1,
      `${PUBLIC}/og-image.png`,
    ),
  ]);
} finally {
  await browser.close();
}
