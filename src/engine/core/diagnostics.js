// Independent of THREE and the game IIFE: also runs if either script cannot be evaluated.
(() => {
  'use strict';
  const edition = '__CW_EDITION__', build = '__CW_BUILD__', spans = /*__CW_SPANS__*/[];
  const prefix = 'cinderwatch.diag.v1.' + edition + '.', started = Date.now();
  const nonce = globalThis.crypto?.getRandomValues(new Uint32Array(1))[0] ?? Math.floor(performance.now() * 1000);
  const session = started + '-' + nonce.toString(36);
  const key = prefix + session, clock = () => Math.round(performance.now());
  const ring = new Array(64);
  let total = 0, version = 0, lastVersion = -1, lastSecond, sample = () => null;
  const retainedKey = 'cinderwatch.diag.retained.v1.' + edition;
  const rows = []; let timeline = null, lastIdleCheck = -Infinity, retained = null;
  let previous = null, previousBasis=null, warned=false, persistent = true, status = 'running', firstError = null, fatalError = null, boot = true;
  let lastSaved = null; // Also available to the optional external browser observer.
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (k?.startsWith(prefix)) keys.push(k);
    }
    keys.sort().reverse();
    // Each tab writes its own key; prefer this tab's prior run on a reload.
    let prior;
    try { prior = sessionStorage.getItem(prefix + 'tab'); sessionStorage.setItem(prefix + 'tab', key); } catch (_) {}
    if (keys.includes(prior)) { keys.splice(keys.indexOf(prior), 1); keys.unshift(prior); }
    let previousKey;
    for (const k of keys) {
      if (!previous) {
        try { const p = JSON.parse(localStorage.getItem(k)); if (p?.schema === 1 && p.edition === edition) { previous = p; previousKey=k; continue; } } catch (_) {}
      }
      localStorage.removeItem(k);
    }
    // Ordinary reloads after an incident should not evict its only surviving evidence.
    // A latest-local candidate could belong to a still-open tab: label its provenance, not a crash.
    try {
      previousBasis=previous ? (prior===previousKey?'same-tab':'latest-local') : null;
      retained=JSON.parse(localStorage.getItem(retainedKey));
      if(retained?.schema!==1 || retained.edition!==edition)retained=null;
      if(previous?.state?.scene==='battle' && (previous.status==='failed' || previous.status==='webgl-reload' || previous.status==='graphics-interrupted' ||
          ['running','hidden','suspended'].includes(previous.status)) &&
          (!retained || previous.started>=retained.started)) {
        retained={...previous,recoveredVia:previousBasis}; localStorage.setItem(retainedKey,JSON.stringify(retained));
      }
    } catch (_) {} // Optional archive; a full quota must not disable ordinary checkpoints.
  } catch (_) { persistent = false; }

  function mark(event, ...values) {
    ring[total++ % ring.length] = [clock(), event, ...values]; version++;
  }
  function snapshot() { try { return sample(); } catch (_) { return null; } }
  function current(state = snapshot()) {
    const events = [];
    for (let i = Math.max(0, total - ring.length); i < total; i++) events.push(ring[i % ring.length]);
    return { schema: 1, edition, build, session, started, atMs: clock(), wallMs: Date.now(), status, state, firstError, fatalError,
      timeline: timeline ? {columns: timeline.columns, rows: rows.slice()} : null,
      viewport: [innerWidth, innerHeight], browser: navigator.userAgent.match(/(?:Edg|Firefox|Chrome|Version)\/[\d.]+/g), events };
  }
  function save(force, state=snapshot(), heartbeat=false) {
    const second = state?.simSecond;
    if (!force && !heartbeat && version === lastVersion && second === lastSecond) return;
    lastVersion = version; lastSecond = second;
    lastSaved = current(state);
    const observed=typeof window.__cwCheckpointSink==='function';
    const json=persistent || observed ? JSON.stringify(lastSaved) : null;
    if (persistent) try { localStorage.setItem(key, json); } catch (_) { persistent = false; }
    // A developer-attached CDP binding only exists in an explicitly observed browser.
    if (observed) {
      try { window.__cwCheckpointSink(json); } catch (_) {}
    }
    if (!persistent && !warned) { warned=true; for (const el of document.querySelectorAll('[data-diag-volatile]')) el.hidden=false; }
  }
  function checkpoint(event, ...values) { mark(event, ...values); save(true); }
  const here = location.href.split(/[?#]/)[0];
  function position(url, line, col) {
    if (url.split(/[?#]/)[0] !== here) return '[external]';
    const range = spans.find(([a,b]) => line >= a && line <= b);
    return range ? range[2] + ':' + (line - range[0] + 1) + ':' + col : edition + '.html:' + line + ':' + col;
  }
  function clean(text) {
    return String(text).slice(0, 8000)
      .replace(/(?:file|https?):\/\/[^\n]*?:(\d+):(\d+)(?=[)\s]|$)/gi, (url, l, c) => position(url.slice(0, -l.length-c.length-2), +l, +c))
      .replace(/(?:file|https?):\/\/[^\s)]+|\b[A-Z]:[\\/][^\n)]+|(?:\/Users|\/home|\/private|\/mnt|\/Volumes)\/[^\n)]+/gi, '[path]');
  }
  function failure(where, err, fatal = false, loc = '') {
    // Keep both the original error and a later fatal one; don't write on every repeat.
    let issue;
    try {
      const message = clean(err?.message ?? err ?? 'Unknown error').slice(0, 240);
      for (const item of [firstError, fatalError]) {
        if (item && item.where === where && item.message === message && (!fatal || item === fatalError)) {
          item.count++; version++; return;
        }
      }
      if (firstError && (!fatal || fatalError)) { mark('additional-error', where); return; }
      issue = { where, message, atMs: clock(), stack: clean(err?.stack || '').split('\n').slice(0, 14).join('\n').slice(0, 2400), loc, state: snapshot(), count: 1 };
    } catch (_) { issue = { where, message: 'Unreadable exception', count: 1 }; }
    if (!firstError) firstError = issue;
    if (fatal) { fatalError = issue; status = 'failed'; document.getElementById('diag-failure').hidden = false; }
    checkpoint(fatal ? 'fatal' : 'error', where);
  }
  function report() {
    return { persistent, previous, previousBasis, retained: retained?.session===previous?.session ? null : retained, previousUnconfirmedEnd: previous ? ['running','hidden','suspended'].includes(previous.status) : null, current: current() };
  }
  function download() {
    const blob = new Blob([JSON.stringify(report(), null, 2)], {type:'application/json'});
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = 'stonebound-' + edition + '-' + session + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function lifecycle(next) { if (status !== 'failed' && status !== 'graphics-interrupted') status = next; }
  window.CWDiag = { mark, checkpoint, failure, report, get lastSaved() { return lastSaved; },
    bind(fn, series) { sample = fn; timeline = series; }, booted() { boot = false; },
    graphics(active, event) {
      if (status !== 'failed') status = active ? 'graphics-interrupted' : (document.hidden ? 'hidden' : 'running');
      checkpoint(event);
    } };
  window.addEventListener('error', e => {
    if (e.message || e.error) failure('window.error', e.error || e.message, boot, e.filename && position(e.filename, e.lineno, e.colno));
  });
  window.addEventListener('unhandledrejection', e => failure('promise.unhandled', e.reason, boot));
  // Only the shared title/battle canvas. The fog overlay deliberately releases its own context.
  // Capture also covers a fresh canvas after a failed title-screen renderer constructor.
  for (const [type, name] of [['webglcontextlost','lost'], ['webglcontextrestored','restored'], ['webglcontextcreationerror','creation-error']]) {
    document.addEventListener(type, e => {
      if (e.target.id === 'gl') checkpoint('main-canvas.context-' + name, clean(e.statusMessage || '').slice(0,240));
    }, true);
  }
  document.addEventListener('click', e => { if (e.target.closest?.('[data-diag-export]')) download(); });
  document.addEventListener('visibilitychange', () => {
    // Some browsers fire hidden *after* pagehide. A visibility notification must not
    // overwrite a confirmed departure / bfcache suspension; pageshow handles resumption.
    if (status !== 'page-left' && status !== 'suspended') lifecycle(document.hidden ? 'hidden' : 'running');
    checkpoint(document.hidden ? 'hidden' : 'visible');
  });
  window.addEventListener('pagehide', e => { lifecycle(e.persisted ? 'suspended' : 'page-left'); checkpoint('pagehide', e.persisted); });
  window.addEventListener('pageshow', e => { if (e.persisted) { lifecycle('running'); checkpoint('resume'); } });
  setInterval(() => {
    if (document.hidden || status!=='running') return;
    const state=snapshot(), now=clock();
    if (timeline && state?.scene==='battle' && !state.paused && (!state.manual || state.simSecond!==lastSecond)) {
      // No frame hook, GPU readback or per-actor traversal. Keep ~24 s of scalar history.
      if (rows.length===12) rows.shift();
      rows.push(timeline.row(now,state)); save(false,state,true); lastIdleCheck=now;
    } else if(now-lastIdleCheck>=10000) { lastIdleCheck=now; save(false,state); }
  }, 2000);
  checkpoint('boot', document.wasDiscarded === true);
})();
