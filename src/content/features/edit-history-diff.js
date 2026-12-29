import { diffWordsWithSpace } from "diff";

const INLINE_SPACE = /^[^\S\n]+$/;

// diffWords() ignores whitespace differences and drops one side's line breaks,
// so compare whitespace too and keep both texts exact.
export function computeWordDiff(oldText, newText) {
  return groupPhrases(diffWordsWithSpace(oldText, newText));
}

// Spaces between two replaced words count as unchanged, which would split a
// replaced phrase into one highlight per word. Make them part of the change.
function groupPhrases(parts) {
  const grouped = [];
  let removed = "";
  let added = "";

  const flush = () => {
    if (removed) grouped.push({ value: removed, removed: true, added: false });
    if (added) grouped.push({ value: added, removed: false, added: true });
    removed = "";
    added = "";
  };

  parts.forEach((part, i) => {
    const next = parts[i + 1];
    if (part.removed) {
      removed += part.value;
    } else if (part.added) {
      added += part.value;
    } else if (
      removed &&
      added &&
      (next?.removed || next?.added) &&
      INLINE_SPACE.test(part.value)
    ) {
      removed += part.value;
      added += part.value;
    } else {
      flush();
      grouped.push(part);
    }
  });
  flush();

  return grouped;
}

export function computeStats(parts) {
  let added = 0;
  let removed = 0;
  for (const part of parts) {
    const words = part.value.trim().split(/\s+/).filter(Boolean).length;
    if (part.added) added += words;
    else if (part.removed) removed += words;
  }
  return { added, removed };
}

export function buildSideBySide(parts) {
  const oldSegments = [];
  const newSegments = [];

  for (const part of parts) {
    if (part.added) {
      newSegments.push({ text: part.value, type: "added" });
    } else if (part.removed) {
      oldSegments.push({ text: part.value, type: "removed" });
    } else {
      oldSegments.push({ text: part.value, type: "unchanged" });
      newSegments.push({ text: part.value, type: "unchanged" });
    }
  }

  return { oldSegments, newSegments };
}

export function buildUnified(parts) {
  return parts.map((part) => {
    if (part.added) return { text: part.value, type: "added" };
    if (part.removed) return { text: part.value, type: "removed" };
    return { text: part.value, type: "unchanged" };
  });
}

export const MARK_START = "\x01";
export const MARK_END = "\x02";

// Markdown that must stay first on its line to render as a heading, list or quote
const BLOCK_PREFIX = /^\s*(?:(?:#{1,6}|[-*+]|\d+[.)]|>)(?:\s+|$))*/;

function appendMarked(text, value) {
  const atLineStart = !text.slice(text.lastIndexOf("\n") + 1).trim();
  const prefix = atLineStart ? value.match(BLOCK_PREFIX)[0] : "";
  const marked = value.slice(prefix.length);
  return text + prefix + (marked && MARK_START + marked + MARK_END);
}

/** Old and new text with the changed parts wrapped in markers, for the preview */
export function buildAnnotatedTexts(parts) {
  let oldText = "";
  let newText = "";
  for (const part of parts) {
    if (part.added) {
      newText = appendMarked(newText, part.value);
    } else if (part.removed) {
      oldText = appendMarked(oldText, part.value);
    } else {
      oldText += part.value;
      newText += part.value;
    }
  }
  return { oldText, newText };
}
