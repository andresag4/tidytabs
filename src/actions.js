import { extractDomain } from './domain.js';
import { runTriage, runTicketTriage } from './group.js';
import { getSettings } from './settings.js';
import { copyText } from './clipboard.js';
import { findDuplicateTabIds, findTabIdsToSleep } from './cleanup.js';
import { siteKey, findSiteKey, originPatterns } from './sitecss.js';
import {
  filterTabsByDomain,
  filterTabIdsByDomain
} from './contextmenu.js';

export async function handleTidy() {
  try {
    const settings = await getSettings();
    await runTriage(settings);
  } catch (e) {
    console.error('tidytabs: tidy failed', e);
  }
}

export async function handleCopyUrls() {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!activeTab || !activeTab.url) return;
    const domain = extractDomain(activeTab.url);
    if (!domain) return;
    const allTabs = await chrome.tabs.query({});
    const urls = filterTabsByDomain(allTabs, domain);
    if (urls.length === 0) return;
    await copyText(urls.join('\n'));
  } catch (e) {
    console.error('tidytabs: copy-domain-urls failed', e);
  }
}

async function forceReload(tabIds) {
  for (const id of tabIds) {
    try {
      await chrome.tabs.reload(id, { bypassCache: true });
    } catch (e) {
      console.error('tidytabs: reload failed for tab', id, e);
    }
  }
}

export async function handleReloadDomain() {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!activeTab || !activeTab.url) return;
    const domain = extractDomain(activeTab.url);
    if (!domain) return;
    const allTabs = await chrome.tabs.query({});
    await forceReload(filterTabIdsByDomain(allTabs, domain));
  } catch (e) {
    console.error('tidytabs: force-reload-domain failed', e);
  }
}

export async function handleReloadWindow() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    await forceReload(tabs.map(t => t.id));
  } catch (e) {
    console.error('tidytabs: force-reload-window failed', e);
  }
}

// Active tab + its group's tabs in tab-strip order; tabs is [] when not in a group.
async function activeGroupTabs() {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab || activeTab.groupId === undefined || activeTab.groupId === -1) return { activeTab, tabs: [] };
  const tabs = await chrome.tabs.query({ groupId: activeTab.groupId });
  return { activeTab, tabs: tabs.sort((a, b) => a.index - b.index) };
}

export async function handleCopyGroupUrls() {
  try {
    const { tabs } = await activeGroupTabs();
    const urls = tabs.map(t => t.url).filter(Boolean);
    if (urls.length === 0) return;
    await copyText(urls.join('\n'));
  } catch (e) {
    console.error('tidytabs: copy-group-urls failed', e);
  }
}

// Only the group's tabs that share the active tab's domain.
export async function handleCopyGroupDomainUrls() {
  try {
    const { activeTab, tabs } = await activeGroupTabs();
    const domain = activeTab && extractDomain(activeTab.url);
    if (!domain) return;
    const urls = filterTabsByDomain(tabs, domain);
    if (urls.length === 0) return;
    await copyText(urls.join('\n'));
  } catch (e) {
    console.error('tidytabs: copy-group-domain-urls failed', e);
  }
}

export async function handleReloadGroup() {
  try {
    const { tabs } = await activeGroupTabs();
    await forceReload(tabs.map(t => t.id));
  } catch (e) {
    console.error('tidytabs: force-reload-group failed', e);
  }
}

export async function handleTriageMerge() {
  try {
    const settings = await getSettings();
    await runTriage(settings, { mergeMode: true });
  } catch (e) {
    console.error('tidytabs: triage-merge failed', e);
  }
}

export async function handleTicketTriage() {
  try {
    const settings = await getSettings();
    await runTicketTriage(settings);
  } catch (e) {
    console.error('tidytabs: ticket-triage failed', e);
  }
}

export async function handleTogglePasswordVisibility() {
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!activeTab || !activeTab.id) return;
    if (typeof activeTab.url !== 'string' || !/^https?:\/\//.test(activeTab.url)) return;
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: () => {
        const passwords = document.querySelectorAll('input[type="password"]');
        if (passwords.length > 0) {
          passwords.forEach(i => {
            i.type = 'text';
            i.setAttribute('data-tidytabs-was-password', 'true');
          });
          return { revealed: passwords.length, restored: 0 };
        }
        const previouslyRevealed = document.querySelectorAll('input[data-tidytabs-was-password]');
        previouslyRevealed.forEach(i => {
          i.type = 'password';
          i.removeAttribute('data-tidytabs-was-password');
        });
        return { revealed: 0, restored: previouslyRevealed.length };
      }
    });
  } catch (e) {
    console.error('tidytabs: toggle-password-visibility failed', e);
  }
}

// One click, all windows: close duplicate tabs, then sleep (discard) what's left that's
// in a collapsed group, on YouTube, or idle — freeing memory/CPU; tabs reload on click.
export async function handleCleanup() {
  try {
    const tabs = await chrome.tabs.query({});
    const closeIds = findDuplicateTabIds(tabs);
    if (closeIds.length) await chrome.tabs.remove(closeIds);

    const closed = new Set(closeIds);
    const collapsed = new Set((await chrome.tabGroups.query({ collapsed: true })).map(g => g.id));
    const sleepIds = findTabIdsToSleep(tabs.filter(t => !closed.has(t.id)), collapsed, Date.now());
    for (const id of sleepIds) {
      try {
        await chrome.tabs.discard(id);
      } catch (e) {
        console.error('tidytabs: discard failed for tab', id, e);
      }
    }
  } catch (e) {
    console.error('tidytabs: cleanup failed', e);
  }
}

// --- Per-site custom CSS (see sitecss.js) ---

const CSS_SCRIPT = { id: 'tidytabs-css', file: 'src/sitecss-content.js' };

// Saves the map, registers the content script for enabled sites we have permission for,
// and runs it in tabs already open there (it then follows storage changes live).
export async function saveSiteCss(map) {
  await chrome.storage.local.set({ customCss: map });
  const matches = [];
  for (const [key, entry] of Object.entries(map)) {
    const origins = originPatterns(key);
    if (entry.enabled && await chrome.permissions.contains({ origins })) matches.push(...origins);
  }
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [CSS_SCRIPT.id] });
  if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [CSS_SCRIPT.id] });
  if (matches.length === 0) return;
  await chrome.scripting.registerContentScripts([
    { id: CSS_SCRIPT.id, js: [CSS_SCRIPT.file], matches, runAt: 'document_start' }
  ]);
  for (const tab of await chrome.tabs.query({ url: matches })) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [CSS_SCRIPT.file] });
    } catch (e) {
      console.error('tidytabs: css inject failed for tab', tab.id, e);
    }
  }
}

async function activeWebHost() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || !/^https?:\/\//.test(tab.url || '')) return null;
  return new URL(tab.url).hostname;
}

export async function handleEditSiteCss() {
  try {
    const host = await activeWebHost();
    if (!host) return;
    await chrome.tabs.create({ url: `css.html?host=${encodeURIComponent(host)}` });
  } catch (e) {
    console.error('tidytabs: edit-site-css failed', e);
  }
}

// Flips this site's CSS on/off; opens the editor when there is none yet or no permission.
export async function handleToggleSiteCss() {
  try {
    const host = await activeWebHost();
    if (!host) return;
    const map = (await chrome.storage.local.get('customCss')).customCss || {};
    const key = findSiteKey(Object.keys(map), host);
    if (!key || !(await chrome.permissions.contains({ origins: originPatterns(key) }))) {
      await chrome.tabs.create({ url: `css.html?host=${encodeURIComponent(siteKey(host))}` });
      return;
    }
    map[key] = { ...map[key], enabled: !map[key].enabled };
    await saveSiteCss(map);
  } catch (e) {
    console.error('tidytabs: toggle-site-css failed', e);
  }
}
