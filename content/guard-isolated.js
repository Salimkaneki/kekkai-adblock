// Kekkai : script isolé (accès aux API de l'extension).
// Relaie les blocages, retire les calques pièges, applique les masquages et gère le sélecteur d'éléments.
(() => {
  'use strict';
  if (window.__kekkaiIso) return;
  window.__kekkaiIso = true;

  const { baseDomain: base } = KekkaiDomain;
  const siteKey = base(location.hostname);
  const safe = new Set([siteKey]);
  try { for (const o of location.ancestorOrigins || []) safe.add(base(new URL(o).hostname)); } catch {}

  const report = (kind, detail) => {
    try { chrome.runtime.sendMessage({ type: 'blocked', kind, detail }); } catch {}
  };

  // ---------- relais des blocages du script MAIN ----------
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__kekkai === true && e.data.kind) report(e.data.kind, e.data.detail);
  });

  // ---------- config + masquages perso ----------
  const style = document.createElement('style');
  style.id = 'kekkai-cosmetic';
  (document.head || document.documentElement).appendChild(style);
  function applyCosmetic(cosmetic) {
    const sels = (cosmetic && cosmetic[siteKey]) || [];
    style.textContent = sels.length ? `${sels.join(',\n')} { display: none !important; }` : '';
  }
  const FEATURES = { antiAdblock: true, skipOpening: true, resume: true };
  let features = { ...FEATURES };
  chrome.storage.local.get({ cosmetic: {}, features: FEATURES }).then((s) => {
    features = { ...FEATURES, ...s.features };
    applyCosmetic(s.cosmetic);
  });
  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area !== 'local') return;
    if (c.cosmetic) applyCosmetic(c.cosmetic.newValue);
    if (c.features) {
      const s = await chrome.storage.local.get({ features: FEATURES });
      features = { ...FEATURES, ...s.features };
    }
  });

  // ---------- suppression des calques pièges ----------
  const isForeign = (href) => {
    try {
      const u = new URL(href, location.href);
      return /^https?:$/.test(u.protocol) && !safe.has(base(u.hostname));
    } catch { return false; }
  };
  function isTrap(el, vw, vh) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    if ((parseInt(cs.zIndex, 10) || 0) < 100) return false;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < vw * vh * 0.5) return false;
    if (el.querySelector('video, canvas')) return false;
    // Lien externe plein écran
    if (el.tagName === 'A' && isForeign(el.href)) return true;
    // Calque transparent et vide qui capte les clics
    const empty = !(el.innerText || '').trim() && !el.querySelector('img, svg, iframe, picture, input, button');
    const transparent = parseFloat(cs.opacity) < 0.1 ||
      (/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) && cs.backgroundImage === 'none');
    return empty && transparent && cs.pointerEvents !== 'none';
  }
  // Fenêtre « Désactive ton bloqueur de pub »
  const NAG_RE = /ad.?block|bloqueur[s]? de pub|bloqueur de publicit|désactiv\S* (votre|ton) bloqueur|disable your ad|ad blocker|adblocker/i;
  function isNag(el, vw, vh) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    if ((parseInt(cs.zIndex, 10) || 0) < 10) return false;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < vw * vh * 0.12) return false;
    if (el.querySelector('video')) return false;
    const txt = (el.innerText || '').slice(0, 1000);
    return txt.length > 0 && txt.length < 1000 && NAG_RE.test(txt);
  }
  // Fond assombri plein écran laissé derrière une fenêtre retirée
  function isBackdrop(el, vw, vh) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed') return false;
    const r = el.getBoundingClientRect();
    return r.width >= vw * 0.9 && r.height >= vh * 0.9 && !(el.innerText || '').trim() && !el.querySelector('img, video, iframe, canvas');
  }
  function unlockPage() {
    for (const n of [document.documentElement, document.body]) {
      if (!n) continue;
      const cs = getComputedStyle(n);
      if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') n.style.setProperty('overflow', 'auto', 'important');
      if (cs.filter && cs.filter !== 'none') n.style.setProperty('filter', 'none', 'important');
      if (cs.position === 'fixed' && n === document.body) n.style.setProperty('position', 'static', 'important');
    }
  }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'HEAD', 'BODY', 'META', 'NOSCRIPT']);
  function sweep() {
    const vw = innerWidth, vh = innerHeight;
    if (!vw || !vh) return;
    // Uniquement les enfants directs de <body>/<html> : les calques internes des lecteurs vidéo restent intacts
    for (const root of [document.body, document.documentElement]) {
      if (!root) continue;
      for (const el of Array.from(root.children)) {
        if (SKIP.has(el.tagName) || el.id === 'kekkai-picker' || el.tagName.startsWith('KEKKAI-')) continue;
        try {
          if (isTrap(el, vw, vh)) { el.remove(); report('overlay', el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')); }
          else if (features.antiAdblock && isNag(el, vw, vh)) {
            el.remove();
            for (const other of Array.from(root.children)) {
              if (!SKIP.has(other.tagName) && !other.tagName.startsWith('KEKKAI-') && isBackdrop(other, vw, vh)) other.remove();
            }
            unlockPage();
            report('antiadblock', location.hostname);
          }
        } catch {}
      }
    }
  }
  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; sweep(); }, 150);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', sweep);
  setInterval(sweep, 2000);

  // ---------- sélecteur d'éléments ("Masquer un élément") ----------
  function buildSelector(el) {
    const stable = (s) => s && !/\d{4,}/.test(s) && s.length < 40;
    if (stable(el.id)) return '#' + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement && parts.length < 5) {
      if (stable(cur.id)) { parts.unshift('#' + CSS.escape(cur.id)); break; }
      let part = cur.tagName.toLowerCase();
      const cls = [...cur.classList].filter(stable).slice(0, 3);
      if (cls.length) part += '.' + cls.map((c) => CSS.escape(c)).join('.');
      const parent = cur.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      cur = parent;
    }
    if (cur === document.body) parts.unshift('body');
    return parts.join(' > ');
  }

  let picking = false;
  function startPicker() {
    if (picking) return;
    picking = true;
    const box = document.createElement('div');
    box.id = 'kekkai-picker';
    box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #e5484d;' +
      'background:rgba(229,72,77,.15);border-radius:4px;transition:all .05s;';
    const tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;' +
      'background:#111;color:#fff;font:13px/1.4 system-ui,sans-serif;padding:8px 12px;border-radius:8px;' +
      'pointer-events:none;box-shadow:0 4px 20px rgba(0,0,0,.4);max-width:90vw;';
    tip.textContent = 'Clique sur l\'élément à masquer. Flèche haut : parent. Échap : annuler.';
    document.documentElement.append(box, tip);

    let target = null;
    const show = (el) => {
      target = el;
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    const onMove = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el !== box && el !== tip) show(el);
    };
    const onClick = async (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type !== 'click' || !target) return;
      const sel = buildSelector(target);
      stop();
      const { cosmetic } = await chrome.storage.local.get({ cosmetic: {} });
      const list = new Set(cosmetic[siteKey] || []);
      list.add(sel);
      cosmetic[siteKey] = [...list];
      await chrome.storage.local.set({ cosmetic });
      toast('Élément masqué', async () => {
        const { cosmetic: c } = await chrome.storage.local.get({ cosmetic: {} });
        c[siteKey] = (c[siteKey] || []).filter((x) => x !== sel);
        await chrome.storage.local.set({ cosmetic: c });
      });
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); stop(); }
      if (e.key === 'ArrowUp' && target?.parentElement && target.parentElement !== document.documentElement) {
        e.preventDefault();
        show(target.parentElement);
      }
    };
    const evs = [['mousemove', onMove], ['click', onClick], ['mousedown', onClick], ['mouseup', onClick], ['keydown', onKey]];
    evs.forEach(([t, f]) => window.addEventListener(t, f, true));
    function stop() {
      picking = false;
      evs.forEach(([t, f]) => window.removeEventListener(t, f, true));
      box.remove();
      tip.remove();
    }
  }
  // ---------- notification façon Material (shadow DOM : le CSS du site ne la touche pas) ----------
  function toast(text, undo) {
    if (window !== window.top) return;
    document.querySelector('kekkai-toast')?.remove();
    const hostEl = document.createElement('kekkai-toast');
    const root = hostEl.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      .t { position: fixed; left: 50%; bottom: 24px; z-index: 2147483647; display: flex; align-items: center; gap: 12px;
        min-height: 48px; padding: 6px 8px 6px 12px; border-radius: 8px; background: #303030; color: #f2f2f2;
        font: 400 14px/20px "Google Sans Text", "Google Sans", Roboto, system-ui, sans-serif;
        box-shadow: 0 4px 12px rgba(0,0,0,.3); opacity: 0; transform: translate(-50%, 16px);
        transition: opacity .3s cubic-bezier(.2,0,0,1), transform .3s cubic-bezier(.2,0,0,1); }
      .t.show { opacity: 1; transform: translate(-50%, 0); }
      .i { width: 24px; height: 24px; border-radius: 6px; background: #0b57d0; color: #fff; display: grid; place-items: center;
        font: 600 13px "Noto Serif CJK JP", serif; }
      .m { padding-right: 8px; }
      button { height: 36px; padding: 0 12px; border: 0; border-radius: 18px; background: none; color: #a8c7fa;
        font: 500 14px "Google Sans", Roboto, system-ui, sans-serif; cursor: pointer; }
      button:hover { background: rgba(255,255,255,.08); }
    </style><div class="t" role="status"><span class="i">結</span><span class="m"></span></div>`;
    const box = root.querySelector('.t');
    root.querySelector('.m').textContent = text;
    if (undo) {
      const b = document.createElement('button');
      b.textContent = 'Annuler';
      b.onclick = () => { undo(); hide(); };
      box.append(b);
    }
    (document.body || document.documentElement).append(hostEl);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('show')));
    const timer = setTimeout(hide, undo ? 5000 : 2500);
    function hide() {
      clearTimeout(timer);
      box.classList.remove('show');
      setTimeout(() => hostEl.remove(), 300);
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (window !== window.top) return;
    if (msg?.type === 'pick') startPicker();
    if (msg?.type === 'toast') toast(msg.text);
  });
})();
