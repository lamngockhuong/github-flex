// Shared by capture.mjs and compose.mjs so raw shots match the frame's panels.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RAW_DIR = path.join(HERE, "raw");

export const PANELS = {
  half: { width: 1184, height: 306 },
  full: { width: 1184, height: 636 },
};
