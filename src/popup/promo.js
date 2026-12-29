// Promotes the author's other products inside the popup.
// The list ships with the extension: showing a promo makes no network request.
const PROMO_REF = "github-flex";

// Product names are brands, only descriptions are translated.
export const PROMO_PRODUCTS = [
  {
    name: "Termote",
    descKey: "promoTermoteDesc",
    url: "https://termote.ohnice.app",
  },
  {
    name: "TabRest",
    descKey: "promoTabrestDesc",
    url: "https://tabrest.ohnice.app",
    chromeOnly: true,
  },
  {
    name: "Specpin",
    descKey: "promoSpecpinDesc",
    url: "https://specpin.ohnice.app",
  },
];

/** Firefox serves extension pages from moz-extension:, Chromium from chrome-extension: */
export function isFirefoxUrl(extensionUrl) {
  return extensionUrl.startsWith("moz-extension:");
}

/** Pick a random product that can be installed in the current browser */
export function pickPromo({ isFirefox, random = Math.random }) {
  const available = PROMO_PRODUCTS.filter((p) => !(isFirefox && p.chromeOnly));
  return available[Math.floor(random() * available.length)];
}

/** Tag the link so the product site can tell where the visit came from */
export function promoUrl(product) {
  const url = new URL(product.url);
  url.searchParams.set("ref", PROMO_REF);
  return url.href;
}
