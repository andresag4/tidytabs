// Content script (classic, not a module): applies this site's custom CSS from storage and
// follows edits/toggles live. Registered by sitecss.js callers only for sites with CSS.
(() => {
  if (window.__tidytabsCss) return; // also injected into already-open tabs; run once
  window.__tidytabsCss = true;

  const host = location.hostname.toLowerCase().replace(/^www\./, '');
  const pick = (map) => {
    let best = null;
    for (const k of Object.keys(map || {})) {
      if ((host === k || host.endsWith('.' + k)) && (!best || k.length > best.length)) best = k;
    }
    return best && map[best];
  };
  const apply = (map) => {
    const entry = pick(map);
    let el = document.getElementById('tidytabs-css');
    if (!entry || !entry.enabled || !entry.css) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('style');
      el.id = 'tidytabs-css';
      document.documentElement.append(el);
    }
    el.textContent = entry.css;
  };

  chrome.storage.local.get('customCss').then(r => apply(r.customCss));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.customCss) apply(changes.customCss.newValue);
  });
})();
