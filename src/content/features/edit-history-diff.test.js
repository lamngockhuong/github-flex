import { describe, expect, it } from "vitest";
import {
  buildAnnotatedTexts,
  buildSideBySide,
  computeStats,
  computeWordDiff,
  MARK_END,
  MARK_START,
} from "./edit-history-diff.js";

const join = (segments) => segments.map((s) => s.text).join("");

function panes(oldText, newText) {
  const { oldSegments, newSegments } = buildSideBySide(
    computeWordDiff(oldText, newText),
  );
  return [join(oldSegments), join(newSegments)];
}

describe("computeWordDiff", () => {
  // The bug this guards: a whitespace-insensitive diff drops one side's line
  // breaks, which merges list items and changes how the preview renders.
  it.each([
    [
      "text added at the end of a line",
      "2. Open checkout on a phone\n3. Tap **Pay now**",
      "2. Open checkout on a phone with a 4G connection\n3. Tap **Pay now**",
    ],
    [
      "text removed at the end of a line",
      "- Only seen on Android\n- Needs more investigation\n",
      "- Seen on Android and iOS\n- Fix: one request\n",
    ],
    [
      "a section inserted between blank lines",
      "Opens in 3 seconds.\n\n## Notes\n\n- One",
      "Opens in 1 second.\n\n## Root cause\n\nOne request per item.\n\n## Notes\n\n- One",
    ],
    ["only line breaks changed", "one two\nthree", "one\n\ntwo three"],
    ["indentation changed", "- a\n- b", "- a\n    - b"],
    ["an empty old text", "", "one\ntwo"],
  ])("keeps both texts intact with %s", (_name, oldText, newText) => {
    expect(panes(oldText, newText)).toEqual([oldText, newText]);
  });

  it("highlights a replaced phrase as one change", () => {
    expect(
      computeWordDiff("cart is really slow today", "cart was very fast today")
        .filter((p) => p.added || p.removed)
        .map((p) => p.value),
    ).toEqual(["is really slow", "was very fast"]);
  });

  it("does not group changes across lines", () => {
    const changed = computeWordDiff("a one\ntwo b", "a 1\n2 b").filter(
      (p) => p.added || p.removed,
    );
    expect(changed.map((p) => p.value)).toEqual(["one", "1", "two", "2"]);
  });

  it("counts changed words", () => {
    expect(
      computeStats(computeWordDiff("is slow now", "takes over 8 seconds now")),
    ).toEqual({ added: 4, removed: 2 });
  });
});

describe("buildAnnotatedTexts", () => {
  const mark = (text) => MARK_START + text + MARK_END;
  const added = (value) => ({ value, added: true, removed: false });
  const same = (value) => ({ value, added: false, removed: false });
  const annotate = (...parts) => buildAnnotatedTexts(parts).newText;

  // A marker in front of "- " or "## " would stop the line from rendering as a
  // list item or heading.
  it.each([
    ["- item", `- ${mark("item")}`],
    ["## Title", `## ${mark("Title")}`],
    ["  2. step", `  2. ${mark("step")}`],
    ["> - quoted", `> - ${mark("quoted")}`],
    ["-", "-"],
  ])(
    "keeps the Markdown prefix of %j outside the marker",
    (value, expected) => {
      expect(annotate(same("before\n"), added(value))).toBe(
        `before\n${expected}`,
      );
    },
  );

  // GitHub's dialog can put a stray space in front of a removed line.
  it("finds the prefix after unchanged indentation", () => {
    expect(annotate(same("before\n "), added("- item"))).toBe(
      `before\n - ${mark("item")}`,
    );
  });

  it("marks the whole change in the middle of a line", () => {
    expect(annotate(same("a "), added("- b"))).toBe(`a ${mark("- b")}`);
  });

  it("keeps bold text at the start of a line inside the marker", () => {
    expect(annotate(added("**bold**"))).toBe(mark("**bold**"));
  });

  it("puts each side's changes in its own text", () => {
    expect(
      buildAnnotatedTexts([
        same("a "),
        { value: "x", added: false, removed: true },
        added("y"),
      ]),
    ).toEqual({ oldText: `a ${mark("x")}`, newText: `a ${mark("y")}` });
  });
});
