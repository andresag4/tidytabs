import { siteKey, findSiteKey, originPatterns, PRESETS } from './sitecss.js';
import { saveSiteCss } from './actions.js';

const host = siteKey(new URLSearchParams(location.search).get('host'));
const $ = (id) => document.getElementById(id);

const map = (await chrome.storage.local.get('customCss')).customCss || {};
const key = findSiteKey(Object.keys(map), host) || host;
const entry = map[key] || { css: PRESETS[key] || '', enabled: true };

$('site').textContent = key;
$('css').value = entry.css;
$('enabled').checked = entry.enabled;

$('save').addEventListener('click', async () => {
  const enabled = $('enabled').checked;
  // Chrome asks once per site; needs this click (a user gesture).
  const granted = !enabled || await chrome.permissions.request({ origins: originPatterns(key) });
  map[key] = { css: $('css').value, enabled };
  await saveSiteCss(map);
  $('status').textContent = granted ? 'Saved ✓' : 'Saved, but not applied: allow access to this site to apply it.';
});
