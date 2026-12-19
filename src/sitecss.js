// Per-site custom CSS. Stored in chrome.storage.local as
//   customCss: { 'shein.com.mx': { css: '...', enabled: true }, ... }
// keyed by hostname without "www."; a key also covers its subdomains.

// Ready-made CSS offered in the editor the first time a site is opened there.
export const PRESETS = Object.freeze({
  // Order details: product thumbnails 2x (45px → 90px); the image also caps itself at 65px tall.
  'shein.com.mx': `.order-products .img-box,
.order-products .img-box > div {
  width: 90px !important;
  min-width: 90px !important;
}
.order-products .img-box img.crop-image-container__img {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
}`
});

export function siteKey(hostname) {
  return typeof hostname === 'string' ? hostname.toLowerCase().replace(/^www\./, '') : '';
}

// The most specific key that covers this hostname, or null.
export function findSiteKey(keys, hostname) {
  const host = siteKey(hostname);
  let best = null;
  for (const k of keys) {
    if ((host === k || host.endsWith('.' + k)) && (!best || k.length > best.length)) best = k;
  }
  return best;
}

export function originPatterns(key) {
  return [`*://${key}/*`, `*://*.${key}/*`];
}
