// Kekkai : script exécuté dans le contexte de la page (world MAIN), dès document_start.
// Neutralise window.open, les clics programmés sur des liens externes et les redirections JS.
(() => {
  'use strict';
  if (window.__kekkaiMain) return;
  Object.defineProperty(window, '__kekkaiMain', { value: true });

  const { baseDomain: base } = KekkaiDomain;

  // Domaines considérés "maison" : la frame elle-même + ses parents (lecteur intégré dans un iframe)
  const safe = new Set();
  if (location.hostname) safe.add(base(location.hostname));
  try { for (const o of location.ancestorOrigins || []) safe.add(base(new URL(o).hostname)); } catch {}

  const report = (kind, detail) => {
    try { window.postMessage({ __kekkai: true, kind, detail: String(detail || '').slice(0, 200) }, '*'); } catch {}
  };

  function isSafe(url) {
    if (url == null || url === '') return false; // window.open() vide = popunder classique
    let u;
    try { u = new URL(String(url), location.href); } catch { return false; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return safe.has(base(u.hostname));
  }

  // Lien qui mène vers un autre site (les téléchargements blob:/data: restent autorisés)
  function isForeignLink(el) {
    if (!el || el.tagName !== 'A' || !el.href || el.hasAttribute('download')) return false;
    if (!/^https?:/i.test(el.href)) return false;
    return !isSafe(el.href);
  }

  const noop = () => {};
  const fakeWindow = () => ({
    closed: false, opener: null, name: '',
    document: { write: noop, writeln: noop, open: noop, close: noop, body: null, documentElement: null },
    location: { href: 'about:blank', assign: noop, replace: noop },
    close() { this.closed = true; }, focus: noop, blur: noop, postMessage: noop, moveTo: noop, resizeTo: noop,
  });

  // Proxy : la fonction garde son toString natif (moins détectable par les anti-adblock)
  const wrap = (obj, key, apply) => {
    const orig = obj[key];
    if (typeof orig !== 'function') return;
    obj[key] = new Proxy(orig, { apply });
  };

  const patched = new WeakSet();
  function patchWindow(win) {
    try {
      if (!win || patched.has(win)) return;
      patched.add(win);

      // 1. window.open
      wrap(win, 'open', (target, thisArg, args) => {
        if (isSafe(args[0])) return Reflect.apply(target, thisArg, args);
        report('popup', args[0] || 'about:blank');
        return fakeWindow();
      });

      // 2. a.click() programmé vers un autre site
      wrap(win.HTMLElement.prototype, 'click', (target, thisArg, args) => {
        if (isForeignLink(thisArg)) { report('click-script', thisArg.href); return; }
        return Reflect.apply(target, thisArg, args);
      });

      // 3. dispatchEvent(new MouseEvent('click')) sur un lien externe
      wrap(win.EventTarget.prototype, 'dispatchEvent', (target, thisArg, args) => {
        const ev = args[0];
        if (ev && ev.type === 'click' && isForeignLink(thisArg)) { report('click-script', thisArg.href); return false; }
        return Reflect.apply(target, thisArg, args);
      });

      // 4. Astuce des popunders : emprunter window.open d'un iframe about:blank tout neuf
      const IF = win.HTMLIFrameElement.prototype;
      for (const prop of ['contentWindow', 'contentDocument']) {
        const d = Object.getOwnPropertyDescriptor(IF, prop);
        if (!d || !d.get) continue;
        Object.defineProperty(IF, prop, {
          configurable: true,
          enumerable: d.enumerable,
          get: new Proxy(d.get, {
            apply(t, th, a) {
              const r = Reflect.apply(t, th, a);
              if (r) {
                try {
                  const w = prop === 'contentWindow' ? r : r.defaultView;
                  void w.document; // lève une erreur si cross-origin
                  patchWindow(w);
                } catch {}
              }
              return r;
            },
          }),
        });
      }
    } catch {}
  }
  patchWindow(window);

  // 5. Vrais clics sur des liens-pièges (calque invisible plein écran, lien transparent...)
  function looksLikeTrap(a) {
    const r = a.getBoundingClientRect();
    const cs = getComputedStyle(a);
    const area = (r.width * r.height) / Math.max(1, innerWidth * innerHeight);
    const empty = !(a.innerText || '').trim() && !a.querySelector('img, svg, picture');
    const invisible = parseFloat(cs.opacity) < 0.2 || cs.visibility === 'hidden';
    const floating = (cs.position === 'fixed' || cs.position === 'absolute') && (parseInt(cs.zIndex, 10) || 0) >= 100;
    return area > 0.3 || invisible || (empty && floating);
  }
  const onPointer = (e) => {
    if (!e.isTrusted) return;
    const a = e.composedPath().find((n) => n && n.tagName === 'A');
    if (!a || !isForeignLink(a) || !looksLikeTrap(a)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === 'click') { report('overlay-link', a.href); a.remove(); }
  };
  for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick']) window.addEventListener(t, onPointer, true);

  // 7. Demandes de notifications : les sites pirates s'en servent pour envoyer pubs et arnaques
  let notifReported = false;
  const reportNotif = (d) => { if (!notifReported) { notifReported = true; report('notification', d); } };
  try {
    const N = window.Notification;
    if (N) {
      wrap(N, 'requestPermission', (t, th, args) => {
        reportNotif(location.hostname);
        if (typeof args[0] === 'function') { try { args[0]('denied'); } catch {} }
        return Promise.resolve('denied');
      });
      const d = Object.getOwnPropertyDescriptor(N, 'permission');
      if (d && d.get) {
        Object.defineProperty(N, 'permission', {
          configurable: true,
          enumerable: d.enumerable,
          get: new Proxy(d.get, { apply: () => 'denied' }),
        });
      }
    }
    if (window.PushManager) {
      wrap(PushManager.prototype, 'subscribe', (t, th, args) => {
        reportNotif(location.hostname);
        return Promise.reject(new DOMException('Registration failed - permission denied', 'NotAllowedError'));
      });
    }
    if (window.Permissions) {
      wrap(Permissions.prototype, 'query', (t, th, args) => {
        const name = args[0] && args[0].name;
        if (name === 'notifications' || name === 'push') {
          return Promise.resolve({ name, state: 'denied', status: 'denied', onchange: null, addEventListener: noop, removeEventListener: noop });
        }
        return Reflect.apply(t, th, args);
      });
    }
  } catch {}

  // 8. Leurre anti-adblock : beaucoup de sites testent juste la présence d'adsbygoogle
  try {
    if (!window.adsbygoogle) {
      const a = [];
      a.loaded = true;
      a.push = () => 0;
      window.adsbygoogle = a;
    }
  } catch {}

  // 6. Redirections JS de la page principale (location.href = pub) via la Navigation API
  if (window === window.top && window.navigation && typeof navigation.addEventListener === 'function') {
    navigation.addEventListener('navigate', (e) => {
      try {
        if (e.userInitiated || !e.cancelable || e.downloadRequest) return;
        const url = e.destination.url;
        if (!/^https?:/i.test(url) || isSafe(url)) return;
        e.preventDefault();
        report('redirect', url);
      } catch {}
    });
  }
})();
