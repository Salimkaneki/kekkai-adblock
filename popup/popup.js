const FEATURES = { antiAdblock: true, skipOpening: true, resume: true };
const DEFAULTS = { protectedHosts: [], allowedHosts: [], customBlocked: [], cosmetic: {}, total: 0, features: FEATURES };
const { baseDomain: base, hostMatches, hostOf } = KekkaiDomain;
const $ = (s) => document.querySelector(s);
const nf = new Intl.NumberFormat('fr-FR');
const plural = (n, one, many) => `${nf.format(n)} ${n > 1 ? many : one}`;
const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

const KINDS = {
  'popup': { label: 'Popup bloqué', icon: 'block' },
  'popup-tab': { label: 'Onglet publicitaire fermé', icon: 'close' },
  'redirect': { label: 'Redirection annulée', icon: 'back' },
  'click-script': { label: 'Clic forcé bloqué', icon: 'target' },
  'overlay': { label: 'Calque invisible retiré', icon: 'shield-check' },
  'overlay-link': { label: 'Lien piège neutralisé', icon: 'shield-check' },
  'notification': { label: 'Demande de notifications bloquée', icon: 'notif-off' },
  'antiadblock': { label: 'Message anti-adblock retiré', icon: 'masks' },
};

let tab, host, state, session = { log: [] }, netCount = 0;
const seenLog = new Set();

// ---------- données ----------
async function save(patch) {
  try {
    await chrome.storage.local.set(patch);
  } catch (e) {
    snack(`Impossible d’enregistrer les paramètres : ${e.message}`);
    return false;
  }
  Object.assign(state, patch);
  try {
    const result = await chrome.runtime.sendMessage({ type: 'sync' });
    if (!result?.ok) throw new Error(result?.error || 'Synchronisation impossible');
    return true;
  } catch (e) {
    snack(`Paramètres enregistrés, mais synchronisation échouée : ${e.message}`);
    return false;
  }
}
const injectNow = async () => {
  try {
    const result = await chrome.runtime.sendMessage({ type: 'inject', tabId: tab.id });
    if (!result?.ok) throw new Error(result?.error || 'Injection impossible');
    return true;
  } catch (e) {
    snack(`Protection enregistrée, mais injection échouée : ${e.message}`);
    return false;
  }
};
const reloadTab = () => chrome.tabs.reload(tab.id);

function normalizeDomain(input) {
  let s = String(input || '').trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '').split(/[/?#:]/)[0].replace(/^\*\./, '').replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : '';
}
const favicon = (domain) => {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', `https://${domain}`);
  u.searchParams.set('size', '32');
  return u.toString();
};
function timeAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

// ---------- snackbar : une action (Annuler, Actualiser...) ----------
let snackTimer;
function snack(text, action) {
  const bar = $('#snackbar');
  const btn = $('#snack-action');
  $('#snack-text').textContent = text;
  btn.hidden = !action;
  if (action) {
    btn.textContent = action.label || 'Annuler';
    btn.onclick = () => { bar.classList.remove('show'); action.fn(); };
  }
  bar.classList.add('show');
  clearTimeout(snackTimer);
  snackTimer = setTimeout(() => bar.classList.remove('show'), action ? 5000 : 2800);
}
const undo = (fn) => ({ label: 'Annuler', fn });

// ---------- navigation entre vues ----------
function go(name, back = false) {
  document.querySelectorAll('.view').forEach((v) => {
    const on = v.id === `view-${name}`;
    v.classList.toggle('active', on);
    v.classList.toggle('back', on && back);
  });
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => go('home', true)));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#view-home').classList.contains('active')) { e.preventDefault(); go('home', true); }
});

// ---------- vue principale ----------
const isProtected = () => hostMatches(host, state.protectedHosts);

function renderStatus() {
  const on = isProtected();
  $('#status-card').classList.toggle('on', on);
  $('#status-icon').innerHTML = icon(on ? 'shield-check' : 'shield-off');
  $('#metrics').hidden = !host;
  $('#switch-row').hidden = !host;
  $('#unsupported').hidden = !!host;
  $('#toggle').checked = on;

  if (!host) {
    $('#status-title').textContent = 'Page non prise en charge';
    $('#host').textContent = tab?.url ? new URL(tab.url).protocol.replace(':', '') + ' : page interne' : '';
  } else {
    $('#status-title').textContent = on ? 'Ce site est protégé' : 'Protection de base';
    $('#host').textContent = host.replace(/^www\./, '');
    $('#switch-sub').textContent = on
      ? 'Popups et redirections bloqués'
      : 'Bloque aussi popups et redirections';
  }

  $('#pick').disabled = !on;
  $('#pick-sub').textContent = on ? 'Clique sur une pub restée visible' : 'Disponible quand la protection est active';
}

let frameQueue = [];
async function renderFrames() {
  const card = $('#frames-card');
  if (!tab || !host || !isProtected()) { card.hidden = true; return; }
  const frames = (await chrome.webNavigation.getAllFrames({ tabId: tab.id }).catch(() => [])) || [];
  frameQueue = [...new Set(frames.map((f) => hostOf(f.url)).filter(Boolean).map(base))]
    .filter((h) => h !== base(host) && !hostMatches(h, state.protectedHosts));
  showFrame();
}
function showFrame() {
  $('#frames-card').hidden = !frameQueue.length;
  $('#frame-more').hidden = frameQueue.length < 2;
  if (frameQueue.length) $('#frame-host').textContent = frameQueue[0];
}
$('#frame-more').onclick = () => { frameQueue.shift(); showFrame(); };
$('#frame-protect').onclick = async () => {
  const target = frameQueue[0];
  const prev = state.protectedHosts;
  if (!await save({ protectedHosts: [...new Set([...prev, target])] })) { renderAll(); return; }
  if (!await injectNow()) { renderAll(); return; }
  renderAll();
  snack(`Lecteur ${target} protégé`, undo(async () => {
    if (!await save({ protectedHosts: prev })) { renderAll(); return; }
    reloadTab();
    renderAll();
  }));
};

function setCount(node, value) {
  const target = Number(value) || 0;
  const from = Number(node.dataset.v ?? 0);
  node.dataset.v = target;
  if (from === target) { node.textContent = nf.format(target); return; }
  if (node.dataset.ready) {
    node.classList.add('bump');
    setTimeout(() => node.classList.remove('bump'), 600);
  }
  node.dataset.ready = '1';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { node.textContent = nf.format(target); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 600);
    node.textContent = nf.format(Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderStats() {
  const guard = tab ? session[`tab_${tab.id}`] || 0 : 0;
  setCount($('#s-guard'), guard);
  setCount($('#s-net'), netCount);
  $('#total').textContent = state.total ? `${nf.format(state.total)} au total` : '';

  const tabLog = tab ? session.log.filter((e) => e.tabId === tab.id) : [];
  $('#activity-sub').textContent = tabLog.length ? `${plural(tabLog.length, 'blocage', 'blocages')} sur cet onglet` : 'Aucun blocage récent';
  $('#sites-sub').textContent = state.protectedHosts.length ? plural(state.protectedHosts.length, 'site', 'sites') : 'Aucun site pour l\'instant';
  const f = features();
  const on = Object.values(f).filter(Boolean).length;
  const a = state.allowedHosts.length;
  $('#rules-sub').textContent = [
    on === Object.keys(FEATURES).length ? 'Toutes les fonctions actives' : plural(on, 'fonction active', 'fonctions actives'),
    a && plural(a, 'exception', 'exceptions'),
  ].filter(Boolean).join(' · ');
}

async function refreshNet() {
  if (!tab) return;
  try { netCount = (await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id })).rulesMatchedInfo.length; } catch {}
  setCount($('#s-net'), netCount);
}

// ---------- sous-pages ----------
function emptyRow(iconId, text) {
  const li = el('li', 'empty');
  if (iconId) li.innerHTML = icon(iconId);
  li.append(text);
  return li;
}

function domainRow(domain, sub, onRemove) {
  const li = el('li');
  const ic = el('span', 'row-icon');
  const img = new Image();
  img.src = favicon(domain);
  img.alt = '';
  img.onerror = () => (ic.innerHTML = icon('language'));
  ic.append(img);
  const text = el('span', 'row-text');
  text.append(el('span', 'row-title', domain));
  if (sub) text.append(el('span', 'row-sub', sub));
  const btn = el('button', 'icon-btn');
  btn.innerHTML = icon('close');
  btn.setAttribute('aria-label', `Retirer ${domain}`);
  btn.title = 'Retirer';
  btn.onclick = onRemove;
  li.append(ic, text, btn);
  return li;
}

function removable(key, domain, label) {
  return async () => {
    const prev = state[key];
    if (!await save({ [key]: prev.filter((x) => x !== domain) })) { renderAll(); return; }
    renderAll();
    snack(`${domain} ${label}`, undo(async () => {
      await save({ [key]: prev });
      renderAll();
    }));
  };
}

function renderLists() {
  const prot = $('#protected');
  prot.replaceChildren();
  if (!state.protectedHosts.length) prot.append(emptyRow('language', 'Active la protection depuis un site pour l\'ajouter ici.'));
  for (const d of state.protectedHosts) {
    const current = host && hostMatches(host, [d]);
    prot.append(domainRow(d, current ? 'Site actuel' : null, removable('protectedHosts', d, 'n\'est plus protégé')));
  }
  for (const [key, emptyText, label] of [
    ['allowedHosts', 'Aucune exception.', 'retiré des exceptions'],
    ['customBlocked', 'Aucun domaine ajouté.', 'retiré des blocages'],
  ]) {
    const ul = $('#' + key);
    ul.replaceChildren();
    if (!state[key].length) { ul.append(emptyRow(null, emptyText)); continue; }
    for (const d of state[key]) ul.append(domainRow(d, null, removable(key, d, label)));
  }
}

function renderActivity() {
  const ul = $('#log');
  ul.replaceChildren();
  const log = tab ? session.log.filter((e) => e.tabId === tab.id).slice(0, 30) : [];
  if (!log.length) ul.append(emptyRow('shield-check', 'Rien à signaler sur cet onglet. Tout est calme.'));
  const firstRender = !seenLog.size;
  for (const e of log) {
    const k = KINDS[e.kind] || { label: e.kind, icon: 'block' };
    const id = `${e.t}|${e.kind}|${e.detail}`;
    const li = el('li', !firstRender && !seenLog.has(id) ? 'new' : null);
    seenLog.add(id);
    const ic = el('span', 'row-icon');
    ic.innerHTML = icon(k.icon);
    const text = el('span', 'row-text');
    const detail = (e.detail || '').replace(/^https?:\/\//, '');
    text.append(el('span', 'row-title', k.label), el('span', 'row-sub', `${timeAgo(e.t)}${detail ? ' · ' + detail : ''}`));
    text.title = e.detail || '';
    li.append(ic, text);

    ul.append(li);
  }

  const n = host ? (state.cosmetic[base(host)] || []).length : 0;
  $('#cosmetic-row').hidden = !n;
  $('#cosmetic-text').textContent = `${plural(n, 'élément masqué', 'éléments masqués')} sur ce site`;
}

// ---------- paramètres ----------
const features = () => Object.fromEntries(
  Object.keys(FEATURES).map((key) => [key, state.features?.[key] ?? FEATURES[key]]),
);
const FEATURE_LABELS = {
  antiAdblock: 'Contournement de l\'anti-adblock',
  skipOpening: 'Bouton Passer l\'opening',
  resume: 'Reprise de lecture',
};
let positionsCount = 0;
function renderSettings() {
  const f = features();
  document.querySelectorAll('[data-feature]').forEach((i) => (i.checked = !!f[i.dataset.feature]));
  $('#history-row').hidden = !positionsCount;
  $('#history-text').textContent = `${plural(positionsCount, 'épisode', 'épisodes')} en cours mémorisés`;
}
document.querySelectorAll('[data-feature]').forEach((input) => {
  input.onchange = async () => {
    const key = input.dataset.feature;
    const prev = features();
    if (!await save({ features: { ...prev, [key]: input.checked } })) { renderAll(); return; }
    renderAll();
    snack(`${FEATURE_LABELS[key]} ${input.checked ? 'activé' : 'désactivé'}`, undo(async () => {
      await save({ features: prev });
      renderAll();
    }));
  };
});
$('#clear-history').onclick = async () => {
  const { positions = {} } = await chrome.storage.local.get('positions');
  await chrome.storage.local.set({ positions: {} });
  positionsCount = 0;
  renderSettings();
  snack('Historique de lecture effacé', undo(async () => {
    await chrome.storage.local.set({ positions });
    positionsCount = Object.keys(positions).length;
    renderSettings();
  }));
};

function renderAll() {
  renderSettings();
  renderStatus();
  renderFrames();
  renderStats();
  renderLists();
  renderActivity();
}

// ---------- actions ----------
async function setProtection(on) {
  const prev = state.protectedHosts;
  const next = on ? [...new Set([...prev, base(host)])] : prev.filter((h) => !hostMatches(host, [h]));
  if (!await save({ protectedHosts: next })) { renderAll(); return; }
  const card = $('#status-card');
  card.classList.remove('pop');
  if (on) {
    void card.offsetWidth;
    card.classList.add('pop');
    if (!await injectNow()) { renderAll(); return; }
    renderAll();
    snack('Protection activée, sans recharger la page', undo(async () => {
      if (!await save({ protectedHosts: prev })) { renderAll(); return; }
      reloadTab();
      renderAll();
    }));
  } else {
    renderAll();
    snack('Protection désactivée', { label: 'Actualiser', fn: reloadTab });
  }
}
$('#toggle').onchange = (e) => setProtection(e.target.checked);

$('#pick').onclick = async () => {
  await chrome.tabs.sendMessage(tab.id, { type: 'pick' }, { frameId: 0 }).catch(() => {});
  window.close();
};

$('#reset-cosmetic').onclick = async () => {
  const key = base(host);
  const prev = state.cosmetic[key];
  const cosmetic = { ...state.cosmetic };
  delete cosmetic[key];
  if (!await save({ cosmetic })) { renderAll(); return; }
  renderAll();
  snack('Éléments réaffichés', undo(async () => {
    await save({ cosmetic: { ...state.cosmetic, [key]: prev } });
    renderAll();
  }));
};

document.querySelectorAll('form.field').forEach((form) => {
  const input = form.querySelector('input');
  input.oninput = () => form.classList.remove('invalid');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = normalizeDomain(input.value);
    if (!d) {
      form.classList.remove('invalid');
      void form.offsetWidth;
      form.classList.add('invalid');
      snack('Ce domaine ne semble pas valide');
      return;
    }
    const key = form.dataset.key;
    if (state[key].includes(d)) { snack(`${d} est déjà dans la liste`); return; }
    if (!await save({ [key]: [...state[key], d] })) { renderAll(); return; }
    input.value = '';
    renderAll();
    snack(`${d} ajouté`);
  };
});

// ---------- mises à jour en direct pendant que le popup est ouvert ----------
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'session' && tab && (changes.log || changes[`tab_${tab.id}`])) {
    if (changes.log) session.log = changes.log.newValue || [];
    if (changes[`tab_${tab.id}`]) session[`tab_${tab.id}`] = changes[`tab_${tab.id}`].newValue || 0;
    renderStats();
    renderActivity();
  }
  if (area === 'local') {
    if (changes.positions) { positionsCount = Object.keys(changes.positions.newValue || {}).length; renderSettings(); }
    for (const [k, v] of Object.entries(changes)) if (k in DEFAULTS) state[k] = v.newValue ?? DEFAULTS[k];
    renderStats();
    if (changes.cosmetic) renderActivity();
  }
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = hostOf(tab?.url);
  state = await chrome.storage.local.get(DEFAULTS);
  positionsCount = Object.keys((await chrome.storage.local.get({ positions: {} })).positions).length;
  session = await chrome.storage.session.get({ log: [], ...(tab ? { [`tab_${tab.id}`]: 0 } : {}) });
  try { netCount = (await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id })).rulesMatchedInfo.length; } catch {}
  renderAll();
  setInterval(refreshNet, 1500);

  const cmds = await chrome.commands?.getAll?.().catch(() => []) || [];
  const sc = cmds.find((c) => c.name === 'toggle-protection')?.shortcut;
  const tip = $('#shortcut-tip');
  tip.hidden = false;
  tip.replaceChildren(sc ? 'Astuce : ' : 'Astuce : définis un raccourci dans chrome://extensions/shortcuts');
  if (sc) {
    sc.replace('Shift', 'Maj').split('+').forEach((key, i) => { if (i) tip.append(' + '); tip.append(el('kbd', null, key)); });
    tip.append(' active ou coupe la protection du site ouvert, sans ouvrir ce menu.');
  }
})();
