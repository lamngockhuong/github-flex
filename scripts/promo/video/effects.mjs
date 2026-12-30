// Sound effects, placed from the video's own timeline. Usage: node effects.mjs out.wav
// The sounds in sfx/ come from the shared music project: sfx make --root "F#" -o sfx
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const { B, CLICKS, KEYS, GIF, WIDE, SCENES, END, DURATION } = vm.runInNewContext(
  `${fs.readFileSync(here("timeline.js"), "utf8")};({B,CLICKS,KEYS,GIF,WIDE,SCENES,END,DURATION})`,
);
const SR = 48000;
const N = SR * DURATION;
const samples = (file) => {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", here(file), "-f", "f32le", "-ac", "2", "-ar", SR, "-"].map(String),
    { maxBuffer: 1 << 28 },
  );
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
};

// [second, sound, level]
const cues = [
  ...CLICKS.map(([t]) => [t, "click", 0.95]),
  // A new screen slides in; the sound is loudest 0.27 s after it starts
  ...SCENES.slice(1).map((s) => [s.at - 0.12, "whoosh", 0.36]),
  // Wide layout: the popup opens, the setting turns on, the divider travels, the popup closes
  [WIDE.popup + 0.1, "pop", 0.44],
  [WIDE.flip + 0.06, "switch", 0.36],
  [WIDE.close, "unpop", 0.36],
  ...WIDE.sweep.slice(2).map(([t]) => [t - 0.75, "swish", 0.2]),
  // Table rows spread out
  [33 * B + 0.05, "swish", 0.32],
  // Alt, then M; the sidebar slides away
  [KEYS.show, "pop", 0.34],
  [KEYS.press - 0.09, "key", 0.5],
  [KEYS.press, "key", 0.62],
  [KEYS.press + 0.08, "swish", 0.28],
  // The image opens large
  [56 * B + 0.03, "zoom", 0.42],
  // Edit History takes over from GitHub's own view
  [75 * B + 0.06, "switch", 0.28],
  // The GIF button appears, "cat" is typed, results arrive
  [GIF.button, "sparkle", 0.3],
  ...GIF.typed.slice(0, 3).map((t, i) => [t, "key", 0.5 + 0.04 * i]),
  [GIF.result, "pop", 0.44],
  // Closing card
  [END - 1.6, "riser", 0.45],
  [END, "impact", 0.5],
  [END + 0.1, "sparkle", 0.26],
];

// Where the music is quiet the effects step back too
const music = samples("soundtrack.m4a");
const beside = (t) => {
  let sum = 0;
  const from = Math.max(0, Math.round((t - 0.6) * SR)) * 2;
  const to = Math.min(music.length, Math.round((t + 0.6) * SR) * 2);
  for (let i = from; i < to; i++) sum += music[i] ** 2;
  return Math.min(1, Math.max(0.5, Math.sqrt(sum / (to - from)) / 0.11));
};

const sounds = {};
const mix = new Float32Array(N * 2);
for (const [t, name, level] of cues) {
  sounds[name] ??= samples(`sfx/${name}.wav`);
  const gain = level * beside(t);
  const start = Math.round(t * SR) * 2;
  sounds[name].forEach((v, i) => {
    if (start + i < mix.length) mix[start + i] += v * gain;
  });
}
execFileSync(
  "ffmpeg",
  ["-v", "error", "-y", "-f", "f32le", "-ac", 2, "-ar", SR, "-i", "-", "-c:a", "pcm_f32le", process.argv[2]].map(String),
  { input: Buffer.from(mix.buffer) },
);
