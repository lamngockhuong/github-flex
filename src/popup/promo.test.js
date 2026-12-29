import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isFirefoxUrl, PROMO_PRODUCTS, pickPromo, promoUrl } from "./promo.js";

// Every product reachable by sweeping the random range, including its edges
function reachable(isFirefox) {
  const names = new Set();
  for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.999999]) {
    names.add(pickPromo({ isFirefox, random: () => r }).name);
  }
  return [...names].sort();
}

describe("pickPromo", () => {
  it("can show every product on Chrome", () => {
    expect(reachable(false)).toEqual(["Specpin", "TabRest", "Termote"]);
  });

  it("never shows Chrome-only products on Firefox", () => {
    expect(reachable(true)).toEqual(["Specpin", "Termote"]);
  });
});

describe("isFirefoxUrl", () => {
  it("tells the browsers apart by extension URL scheme", () => {
    expect(isFirefoxUrl("moz-extension://abc/")).toBe(true);
    expect(isFirefoxUrl("chrome-extension://abc/")).toBe(false);
  });
});

describe("promoUrl", () => {
  it("adds the referral tag", () => {
    expect(promoUrl({ url: "https://termote.ohnice.app" })).toBe(
      "https://termote.ohnice.app/?ref=github-flex",
    );
  });
});

describe("promo translations", () => {
  it.each(["en", "ja", "vi"])("are complete in %s", (locale) => {
    const messages = JSON.parse(
      readFileSync(`_locales/${locale}/messages.json`, "utf8"),
    );
    const keys = PROMO_PRODUCTS.map((p) => p.descKey);
    for (const key of ["promoLabel", "promoDismiss", ...keys]) {
      expect(messages[key]?.message, key).toBeTruthy();
    }
  });
});
