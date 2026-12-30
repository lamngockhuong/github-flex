// Render the promo video. Needs ffmpeg and playwright's chromium.
// Usage: node render.mjs out.mp4 [fps]
//        node render.mjs --stills dir 1.5 7 12.2 ...
//        node render.mjs --sound in.mp4 out.mp4   (new sound on a finished picture)
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [first, ...rest] = process.argv.slice(2);
const DURATION = 60;
const WORKERS = 6;
const run = (cmd, args) => {
  const { status, signal, error } = spawnSync(cmd, args, { stdio: "inherit" });
  if (status !== 0)
    throw new Error(`${cmd} failed: ${error?.message ?? signal ?? status}`);
};
// soundtrack.m4a is already cut to the beat grid of timeline.js; the effects go on top of it.
const addSound = (input, out, tmp) => {
  const effects = path.join(tmp, "effects.wav");
  run(process.execPath, [path.join(HERE, "effects.mjs"), effects]);
  run("ffmpeg", [
    ...["-y", "-loglevel", "error", ...input],
    ...["-i", path.join(HERE, "soundtrack.m4a"), "-i", effects],
    "-filter_complex",
    // The music dips for a moment under each effect, so that clicks on a drum beat are heard
    "[2]asplit[fx][key];[1][key]sidechaincompress=threshold=0.06:ratio=3:attack=1:release=140[bed];" +
      "[bed][fx]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.8:level=0[a]",
    ...["-map", "0:v", "-map", "[a]", "-c:v", "copy", "-ar", "48000"],
    ...["-c:a", "aac", "-b:a", "192k", "-t", String(DURATION)],
    ...["-movflags", "+faststart", out],
  ]);
};
const withTempDir = async (work) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ghflex-video-"));
  try {
    await work(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
if (first === "--sound") {
  if (path.resolve(rest[0]) === path.resolve(rest[1]))
    throw new Error("Write to another file than the one being read");
  await withTempDir((tmp) => addSound(["-i", rest[0]], rest[1], tmp));
  process.exit();
}
const browser = await chromium.launch();
async function open() {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  page.on("pageerror", (e) => {
    console.error(e);
    process.exit(1);
  });
  await page.goto(`file://${HERE}/index.html`);
  await page.evaluate(() => window.ready);
  return page;
}
const shoot = async (page, t) => {
  await page.evaluate((s) => window.seek(s), t);
  return page.screenshot({ type: "jpeg", quality: 95 });
};
if (first === "--stills") {
  const page = await open();
  for (const t of rest.slice(1))
    fs.writeFileSync(
      path.join(rest[0], `${t.padStart(5, "0")}.jpg`),
      await shoot(page, Number(t)),
    );
} else {
  const fps = Number(rest[0] || 60);
  const total = DURATION * fps;
  await withTempDir(async (tmp) => {
    // Each worker encodes its own stretch; the parts are then joined without re-encoding.
    const parts = await Promise.all(
      Array.from({ length: WORKERS }, async (_, w) => {
        const file = path.join(tmp, `${w}.mp4`);
        const page = await open();
        const ff = spawn(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-f",
            "image2pipe",
            "-c:v",
            "mjpeg",
            "-r",
            fps,
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "17",
            "-threads",
            "2",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            file,
          ].map(String),
          { stdio: ["pipe", "inherit", "inherit"] },
        );
        const done = new Promise((ok, no) =>
          ff.on("close", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())),
        );
        for (
          let i = Math.round((total * w) / WORKERS);
          i < Math.round((total * (w + 1)) / WORKERS);
          i++
        ) {
          if (!ff.stdin.write(await shoot(page, i / fps)))
            await new Promise((r) => ff.stdin.once("drain", r));
        }
        ff.stdin.end();
        await done;
        return file;
      }),
    );
    fs.writeFileSync(
      path.join(tmp, "list.txt"),
      parts.map((p) => `file '${p}'`).join("\n"),
    );
    addSound(
      ["-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt")],
      first,
      tmp,
    );
  });
}
await browser.close();
