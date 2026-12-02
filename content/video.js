// Kekkai : confort vidéo. Passer l'opening (bouton + touche O) et reprise de lecture.
// Chargé dans toutes les frames, mais ne s'active que si la page ou une page parente est un site protégé :
// ainsi un lecteur intégré depuis un autre domaine en profite aussi.
(() => {
  'use strict';
  if (window.__kekkaiVideo) return;
  window.__kekkaiVideo = true;

  const SKIP_SECONDS = 85;          // durée classique d'un opening d'anime
  const OPENING_WINDOW = 360;       // le bouton n'apparaît que dans les 6 premières minutes
  const MIN_EPISODE = 600;          // vidéos de plus de 10 min seulement
  const FEATURES = { antiAdblock: true, skipOpening: true, resume: true };

  const { hostMatches } = KekkaiDomain;
  const hosts = [location.hostname];
  try { for (const o of location.ancestorOrigins || []) hosts.push(new URL(o).hostname); } catch {}

  let features = { ...FEATURES };
  let active = false;
  let started = false;

  async function load() {
    const s = await chrome.storage.local.get({ protectedHosts: [], features: FEATURES });
    features = { ...FEATURES, ...s.features };
    active = hosts.filter(Boolean).some((h) => hostMatches(h.toLowerCase(), s.protectedHosts));
    if (active && !started) start();
    if (!active) hideAll();
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'local' && (c.protectedHosts || c.features)) load();
  });
  load();

  // ---------- utilitaires ----------
  const fmt = (t) => {
    t = Math.floor(t);
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(s).padStart(2, '0')}`;
  };
  const pageKey = () => location.origin + location.pathname + location.search;
  const states = new WeakMap();
  const state = (v) => {
    if (!states.has(v)) states.set(v, { skipped: false, resumeOffered: false, lastSave: 0 });
    return states.get(v);
  };
  const isEditable = (n) => n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));

  // Vidéo principale : la plus grande vidéo visible de la frame
  let video = null;
  function findVideo() {
    let best = null, bestArea = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (r.width < 200 || r.height < 110 || area <= bestArea) continue;
      best = v;
      bestArea = area;
    }
    if (best !== video) {
      video = best;
      const v = best;
      if (v && !v.__kekkai) {
        v.__kekkai = true;
        v.addEventListener('timeupdate', () => onTime(v));
        v.addEventListener('loadedmetadata', () => offerResume(v));
        v.addEventListener('play', () => offerResume(v));
        v.addEventListener('emptied', () => states.delete(v)); // nouvel épisode chargé dans le même lecteur
      }
      if (video) offerResume(video);
    }
    return video;
  }

  // ---------- reprise de lecture ----------
  async function savePos(t, d) {
    const key = pageKey();
    const { positions = {} } = await chrome.storage.local.get('positions');
    if (t > d - 90) delete positions[key]; // épisode terminé
    else if (t > 30) positions[key] = { t: Math.floor(t), d: Math.floor(d), at: Date.now(), title: document.title.slice(0, 80) };
    const keys = Object.keys(positions);
    if (keys.length > 300) keys.sort((a, b) => positions[a].at - positions[b].at).slice(0, keys.length - 300).forEach((k) => delete positions[k]);
    await chrome.storage.local.set({ positions });
  }

  async function offerResume(v) {
    if (!active || !features.resume) return;
    const st = state(v);
    const d = v.duration;
    if (st.resumeOffered || !isFinite(d) || d < 300) return;
    st.resumeOffered = true;
    const { positions = {} } = await chrome.storage.local.get('positions');
    const pos = positions[pageKey()];
    if (!pos || pos.t < 30 || pos.t > d - 90 || Math.abs(v.currentTime - pos.t) < 15) return;
    showResume(v, pos.t);
  }

  // ---------- passer l'opening ----------
  let lastMouse = 0;
  function onTime(v) {
    if (!active || v !== video) return;
    const st = state(v);
    const d = v.duration;
    if (!isFinite(d) || d < 300) return;
    if (features.resume && !v.paused && Date.now() - st.lastSave > 5000) {
      st.lastSave = Date.now();
      savePos(v.currentTime, d).catch(() => {});
    }
    updateSkip();
  }

  function updateSkip() {
    const v = video;
    if (!ui || !v) return;
    const st = state(v);
    const show = active && features.skipOpening && !st.skipped && v.duration >= MIN_EPISODE &&
      v.currentTime >= 1 && v.currentTime < OPENING_WINDOW && !v.paused &&
      (Date.now() - lastMouse < 3000 || v.currentTime < 10);
    ui.skip.hidden = !show;
  }

  function doSkip(v) {
    if (!v || !isFinite(v.duration)) return false;
    const st = state(v);
    const from = v.currentTime;
    v.currentTime = Math.min(v.duration - 1, from + SKIP_SECONDS);
    st.skipped = true;
    ensureUI();
    ui.skip.hidden = true;
    ui.resume.hidden = true;
    toast(`Opening passé, reprise à ${fmt(v.currentTime)}`, () => { v.currentTime = from; st.skipped = false; });
    return true;
  }

  // ---------- interface sur la vidéo (shadow DOM : le CSS du site ne la touche pas) ----------
  let ui = null;
  function ensureUI() {
    if (ui) return ui;
    const host = document.createElement('kekkai-video-ui');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;left:0;top:0;width:0;height:0;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      * { box-sizing: border-box; font-family: "Google Sans", "Google Sans Text", Roboto, system-ui, sans-serif; }
      [hidden] { display: none !important; }
      button { all: unset; cursor: pointer; }
      .layer { position: absolute; inset: 0; }
      .pill, .card {
        position: absolute; pointer-events: auto; display: flex; align-items: center;
        color: #fff; background: rgba(32, 33, 36, .9); box-shadow: 0 4px 16px rgba(0, 0, 0, .45);
        -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
        animation: in .28s cubic-bezier(.2, 0, 0, 1);
      }
      .skip {
        right: 24px; bottom: 80px; gap: 10px; height: 44px; padding: 0 12px 0 20px; border-radius: 22px;
        border: 1px solid rgba(255, 255, 255, .22); font-size: 15px; font-weight: 500; letter-spacing: .1px;
        transition: background .2s, color .2s;
      }
      .skip:hover { background: #fff; color: #1f1f1f; }
      .skip svg { width: 20px; height: 20px; fill: currentColor; }
      kbd { font: 500 11px/1 inherit; padding: 3px 6px; border-radius: 6px; border: 1px solid currentColor; opacity: .65; }
      .card { gap: 4px; min-height: 48px; padding: 4px 4px 4px 16px; border-radius: 12px; font-size: 14px; }
      .resume { left: 24px; bottom: 80px; }
      .toast { left: 0; right: 0; top: 20px; margin: 0 auto; width: max-content; max-width: calc(100% - 32px); }
      .action { height: 36px; padding: 0 12px; border-radius: 18px; color: #a8c7fa; font-weight: 500; }
      .action:hover { background: rgba(168, 199, 250, .14); }
      .close { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; color: #c4c7c5; }
      .close:hover { background: rgba(255, 255, 255, .1); }
      .close svg { width: 18px; height: 18px; fill: currentColor; }
      .msg { padding-right: 6px; }
      .small .skip { right: 12px; bottom: 56px; height: 36px; font-size: 13px; padding: 0 10px 0 14px; }
      .small .skip kbd { display: none; }
      .small .resume { left: 12px; bottom: 56px; }
      @keyframes in { from { opacity: 0; transform: translateY(8px); } }
      @media (prefers-reduced-motion: reduce) { .pill, .card { animation: none; } }
    </style>
    <div class="layer">
      <button class="pill skip" hidden title="Avancer de ${SKIP_SECONDS} secondes">Passer l'opening
        <svg viewBox="0 -960 960 960"><path d="M660-240v-480h80v480h-80Zm-440 0v-480l360 240-360 240Z"/></svg><kbd>O</kbd></button>
      <div class="card resume" hidden role="status">
        <span class="msg"></span><button class="action">Reprendre</button>
        <button class="close" aria-label="Fermer"><svg viewBox="0 -960 960 960"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg></button>
      </div>
      <div class="card toast" hidden role="status"><span class="msg"></span><button class="action">Annuler</button></div>
    </div>`;
    ui = {
      host,
      layer: root.querySelector('.layer'),
      skip: root.querySelector('.skip'),
      resume: root.querySelector('.resume'),
      toast: root.querySelector('.toast'),
    };
    ui.skip.addEventListener('click', (e) => { e.stopPropagation(); doSkip(video); });
    for (const n of [ui.skip, ui.resume, ui.toast]) {
      // le clic ne doit pas atteindre le lecteur (pause) ni un calque publicitaire
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) n.addEventListener(t, (e) => e.stopPropagation());
    }
    return ui;
  }

  function place() {
    if (!ui || !video) return;
    const fs = document.fullscreenElement;
    const parent = fs && fs !== video && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
    if (ui.host.parentNode !== parent) parent.appendChild(ui.host);
    const r = video.getBoundingClientRect();
    Object.assign(ui.host.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    ui.layer.classList.toggle('small', r.width < 560);
  }

  let resumeTimer;
  function showResume(v, t) {
    ensureUI();
    ui.resume.querySelector('.msg').textContent = `Tu t'étais arrêté à ${fmt(t)}`;
    ui.resume.querySelector('.action').onclick = (e) => {
      e.stopPropagation();
      v.currentTime = t;
      state(v).skipped = true; // déjà passé l'opening la dernière fois
      ui.resume.hidden = true;
      if (v.paused) v.play().catch(() => {});
    };
    ui.resume.querySelector('.close').onclick = (e) => { e.stopPropagation(); ui.resume.hidden = true; };
    ui.resume.hidden = false;
    place();
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => (ui.resume.hidden = true), 15000);
  }

  let toastTimer;
  function toast(text, undo) {
    ensureUI();
    ui.toast.querySelector('.msg').textContent = text;
    const btn = ui.toast.querySelector('.action');
    btn.hidden = !undo;
    btn.onclick = (e) => { e.stopPropagation(); ui.toast.hidden = true; undo && undo(); };
    ui.toast.hidden = false;
    place();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (ui.toast.hidden = true), 4000);
  }

  function hideAll() {
    if (!ui) return;
    ui.skip.hidden = ui.resume.hidden = ui.toast.hidden = true;
  }

  // ---------- démarrage ----------
  function start() {
    started = true;
    findVideo();
    setInterval(() => {
      if (!active) return;
      findVideo();
      if (video && (features.skipOpening || features.resume)) {
        ensureUI();
        updateSkip();
        if (!ui.skip.hidden || !ui.resume.hidden || !ui.toast.hidden) place();
      }
    }, 300);
    document.addEventListener('mousemove', () => { lastMouse = Date.now(); }, { passive: true });
    document.addEventListener('fullscreenchange', place);

    // Touche O : passer l'opening. Si la vidéo est dans une autre frame, on relaie via le service worker.
    window.addEventListener('keydown', (e) => {
      if (!active || !features.skipOpening) return;
      if (e.key !== 'o' && e.key !== 'O') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isEditable(e.target) || isEditable(document.activeElement)) return;
      if (findVideo() && isFinite(video.duration)) {
        e.preventDefault();
        e.stopPropagation();
        doSkip(video);
      } else {
        chrome.runtime.sendMessage({ type: 'video-cmd', cmd: 'skip' }).catch(() => {});
      }
    }, true);
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'video-cmd' && msg.cmd === 'skip' && active && features.skipOpening && findVideo() && isFinite(video.duration)) {
        doSkip(video);
      }
    });
  }
})();
