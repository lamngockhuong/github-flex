import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("webextension-polyfill", () => ({ default: {} }));
// dom.js creates a DOMParser on import, which Node does not have
vi.mock("../../shared/dom.js", () => ({ setTrustedHTML: () => {} }));

import { sidebarToggle } from "./sidebar-toggle.js";

const PANE = '[class*="prc-PageLayout-PaneWrapper"]';
const pane = (position, className = "prc-PageLayout-PaneWrapper-abc") => ({
  className,
  dataset: { position },
});

function stubPage(matches) {
  vi.stubGlobal("document", {
    querySelectorAll: (selector) => matches[selector] ?? [],
  });
}

describe("sidebarToggle.findSidebar", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ignores the left file tree pane", () => {
    stubPage({ [PANE]: [pane("start")] });
    expect(sidebarToggle.findSidebar()).toBeNull();
  });

  it("finds the right metadata pane", () => {
    const metadata = pane("end");
    stubPage({ [PANE]: [metadata] });
    expect(sidebarToggle.findSidebar()).toBe(metadata);
  });

  it("finds the metadata pane when a left pane comes first", () => {
    const metadata = pane("end");
    stubPage({ [PANE]: [pane("start"), metadata] });
    expect(sidebarToggle.findSidebar()).toBe(metadata);
  });

  it("ignores the split diff pane", () => {
    stubPage({ [PANE]: [pane("end", "DiffComparisonViewer-pane")] });
    expect(sidebarToggle.findSidebar()).toBeNull();
  });

  it("falls back to other layouts when only a left pane matches", () => {
    const metadata = { className: "", dataset: {} };
    stubPage({
      [PANE]: [pane("start")],
      '[data-testid="issue-viewer-metadata-container"]': [metadata],
    });
    expect(sidebarToggle.findSidebar()).toBe(metadata);
  });
});
