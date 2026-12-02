// Kekkai : service worker
// 1. Ferme les onglets popup / popunder ouverts depuis un site protégé
// 2. Annule les redirections automatiques (client_redirect) vers un autre domaine
// 3. Injecte les scripts de protection uniquement sur les sites protégés
// 4. Gère les règles réseau perso (domaines bloqués / autorisés)

importScripts('domain-utils.js');

const FEATURES = { antiAdblock: true, skipOpening: true, resume: true };
const DEFAULTS = { protectedHosts: [], allowedHosts: [], customBlocked: [], cosmetic: {}, total: 0, features: FEATURES };
const RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other',
];
const { baseDomain, hostOf, hostMatches, sameSite } = KekkaiDomain;
const getState = () => chrome.storage.local.get(DEFAULTS);

// ---------- compteur + journal ----------
async function bump(tabId, kind, detail) {
  if (tabId == null || tabId < 0) return;
  const key = `tab_${tabId}`;
  const s = await chrome.storage.session.get({ [key]: 0, log: [] });
  const n = s[key] + 1;
  const log = [{ t: Date.now(), tabId, kind, detail: String(detail || '').slice(0, 200) }, ...s.log].slice(0, 60);
  await chrome.storage.session.set({ [key]: n, log });
  chrome.action.setBadgeText({ tabId, text: String(n) }).catch(() => {});
  const { total } = await chrome.storage.local.get({ total: 0 });
  await chrome.storage.local.set({ total: total + 1 });
}

// ---------- synchro scripts + règles ----------
async function syncContentScripts(state) {
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const owned = existing.filter((script) => ['guard-main', 'guard-isolated'].includes(script.id));
  if (owned.length) await chrome.scripting.unregisterContentScripts({ ids: owned.map((script) => script.id) });
  if (!state.protectedHosts.length) return;
  const matches = state.protectedHosts.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]);
  const common = { matches, runAt: 'document_start', allFrames: true, matchOriginAsFallback: true };
  await chrome.scripting.registerContentScripts([
    { id: 'guard-main', js: ['domain-utils.js', 'content/guard-main.js'], world: 'MAIN', ...common },
    { id: 'guard-isolated', js: ['domain-utils.js', 'content/guard-isolated.js'], css: ['content/cosmetic.css'], ...common },
  ]);
}

async function syncDynamicRules(state) {
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  const addRules = [];
  if (state.customBlocked.length) {
    addRules.push({
      id: 1001, priority: 2, action: { type: 'block' },
      condition: { requestDomains: state.customBlocked, resourceTypes: RESOURCE_TYPES },
    });
  }
  if (state.allowedHosts.length) {
    addRules.push({
      id: 1002, priority: 10, action: { type: 'allow' },
      condition: { requestDomains: state.allowedHosts, resourceTypes: RESOURCE_TYPES },
    });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules });
}

async function syncAll() {
  try {
    const state = await getState();
    await syncContentScripts(state);
    await syncDynamicRules(state);
    const antiAdblock = { ...FEATURES, ...state.features }.antiAdblock;
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      antiAdblock ? { enableRulesetIds: ['antiadblock'] } : { disableRulesetIds: ['antiadblock'] });
    return { ok: true };
  } catch (e) {
    console.error('[Kekkai] sync', e);
    return { ok: false, error: String(e?.message || e) };
  }
}
let syncChain = Promise.resolve();
const queueSync = () => (syncChain = syncChain.then(syncAll, syncAll));

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: '#0b57d0' });
  queueSync();
});
chrome.runtime.onStartup.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: '#0b57d0' });
  queueSync();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.protectedHosts || changes.allowedHosts || changes.customBlocked || changes.features) queueSync();
});

// ---------- messages ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'blocked') {
    bump(sender.tab?.id, msg.kind, msg.detail);
  } else if (msg?.type === 'sync') {
    queueSync().then(sendResponse);
    return true;
  } else if (msg?.type === 'video-cmd' && sender.tab) {
    // touche pressée dans une frame sans vidéo : on relaie à toutes les frames de l'onglet
    chrome.tabs.sendMessage(sender.tab.id, { type: 'video-cmd', cmd: msg.cmd }).catch(() => {});
  } else if (msg?.type === 'inject') {
    queueSync()
      .then((result) => {
        if (!result.ok) throw new Error(result.error);
        return injectNow(msg.tabId);
      })
      .then(() => sendResponse({ ok: true }), (e) => {
        console.error('[Kekkai] inject', e);
        sendResponse({ ok: false, error: String(e?.message || e) });
      });
    return true;
  }
});

// ---------- activation immédiate, sans recharger la page ----------
async function injectNow(tabId) {
  const target = { tabId, allFrames: true };
  const results = await Promise.allSettled([
    chrome.scripting.executeScript({ target, files: ['domain-utils.js', 'content/guard-main.js'], world: 'MAIN', injectImmediately: true }),
    chrome.scripting.executeScript({ target, files: ['domain-utils.js', 'content/guard-isolated.js'], injectImmediately: true }),
    chrome.scripting.insertCSS({ target, files: ['content/cosmetic.css'] }),
  ]);
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length) throw failed[0].reason;
}

// ---------- raccourci clavier ----------
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-protection') return;
  tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  const host = hostOf(tab?.url);
  if (!host) return;
  const state = await getState();
  const on = !hostMatches(host, state.protectedHosts);
  const protectedHosts = on
    ? [...new Set([...state.protectedHosts, baseDomain(host)])]
    : state.protectedHosts.filter((h) => !hostMatches(host, [h]));
  await chrome.storage.local.set({ protectedHosts });
  const syncResult = await queueSync();
  if (!syncResult.ok) {
    chrome.tabs.sendMessage(tab.id, { type: 'toast', text: 'Paramètres enregistrés, mais synchronisation échouée' }, { frameId: 0 }).catch(() => {});
    return;
  }
  if (on) {
    try {
      await injectNow(tab.id);
    } catch (e) {
      console.error('[Kekkai] inject', e);
      chrome.tabs.sendMessage(tab.id, { type: 'toast', text: 'Protection enregistrée, mais injection échouée' }, { frameId: 0 }).catch(() => {});
      return;
    }
    chrome.tabs.sendMessage(tab.id, { type: 'toast', text: 'Protection activée sur ce site' }, { frameId: 0 }).catch(() => {});
  } else {
    chrome.tabs.reload(tab.id);
  }
});

// ---------- popups / popunders ----------
function judge(from, url, state) {
  const to = hostOf(url);
  if (!to) return !url || url === 'about:blank' ? 'wait' : 'ok';
  if (sameSite(from, to) || hostMatches(to, state.protectedHosts)) return 'ok';
  return 'block';
}

async function kill(tabId, sourceTabId, url) {
  chrome.tabs.remove(tabId).catch(() => {});
  chrome.tabs.update(sourceTabId, { active: true }).catch(() => {});
  bump(sourceTabId, 'popup-tab', url);
}

chrome.webNavigation.onCreatedNavigationTarget.addListener(async (d) => {
  const state = await getState();
  let src;
  try { src = await chrome.tabs.get(d.sourceTabId); } catch { return; }
  const from = hostOf(src.url || src.pendingUrl);
  if (!hostMatches(from, state.protectedHosts)) return;
  const verdict = judge(from, d.url, state);
  if (verdict === 'block') return kill(d.tabId, d.sourceTabId, d.url);
  if (verdict === 'wait') {
    // Onglet ouvert en about:blank puis redirigé : on surveille sa prochaine navigation
    await chrome.storage.session.set({ [`pend_${d.tabId}`]: { from, src: d.sourceTabId, t: Date.now() } });
  }
});

chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0) return;
  const key = `pend_${d.tabId}`;
  const { [key]: p } = await chrome.storage.session.get(key);
  if (!p) return;
  await chrome.storage.session.remove(key);
  if (Date.now() - p.t > 15000) return;
  const state = await getState();
  if (judge(p.from, d.url, state) === 'block') kill(d.tabId, p.src, d.url);
});

// ---------- redirections automatiques de l'onglet principal ----------
chrome.webNavigation.onCommitted.addListener(async (d) => {
  if (d.frameId !== 0) return;
  const key = `url_${d.tabId}`;
  const { [key]: prev } = await chrome.storage.session.get(key);
  await chrome.storage.session.set({ [key]: d.url });
  if (!prev || !(d.transitionQualifiers || []).includes('client_redirect')) return;

  const state = await getState();
  const from = hostOf(prev);
  const to = hostOf(d.url);
  if (!from || !to || !hostMatches(from, state.protectedHosts)) return;
  if (sameSite(from, to) || hostMatches(to, state.protectedHosts)) return;

  await chrome.storage.session.set({ [key]: prev });
  chrome.tabs.update(d.tabId, { url: prev }).catch(() => {});
  bump(d.tabId, 'redirect', d.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove([`tab_${tabId}`, `url_${tabId}`, `pend_${tabId}`]);
});
