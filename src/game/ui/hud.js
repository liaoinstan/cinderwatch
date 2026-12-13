
const HUD_COLORS = { bg: 'rgba(9,11,17,0.86)', bg2: 'rgba(24,27,38,0.94)', bd: '#5d4c35', bdHi: '#e8b04a', tx: '#efe4cd', dim: '#a79e8a', amber: '#e8b04a', ember: '#ff8a3c', cold: '#8fc7ff', red: '#e5553c', dark: '#0b0d14', ok: '#9fd08a' };

const UI = (() => {
  const U = {
    ctx: null, s: 3, insetTop: 0, goldShown: 0, hurt: 0, coins: [], msg: null, hover: null, menu: null, armed: null, mx: -1, my: -1, inside: false,
    btns: [], hotBtn: null, press: null, gp: { sel: -1, t: 0, prev: [] , active: false }, goldBump: 0, deny: 0, titleT: 0, rangeMesh: null, padMesh: null, manual: false,
    touch: false, ptrs: new Map(), gest: null, lastTap: { t: -9, x: 0, y: 0 }, waveRect: null, statusRect: null, menuRect: null, showFps: false, wake: null, panning: false,
    heroSelected: null, inspected: null, heroRect: null, inspectRect: null, heroDeny: 0, heroMark: null,
    hud: [], tips: [], tip: null, keys: new Set(), vvT: 0, vvN: 0,
  };
  const COLR = HUD_COLORS;
  const HERO_MARK_TIME = 1.3;
  const _pv = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function proj(x, y, z) { _pv.set(x, y, z).project(R.cam); return { x: (_pv.x * .5 + .5) * R.dw, y: (1 - (_pv.y * .5 + .5)) * R.dh }; }
  U.proj = proj;
  U.playerActive = () => U.manual;
  U.setManual = on => { U.manual = !!on; if (!on) { U.menu = null; U.armed = null; } };
  U.banner = (text, dur, big) => { U.msg = { text, t: 0, dur, big }; };
  U.ping = (x, y, z, byPlayer) => { fxTimed(4, x, y + .12, z, 5, 5, byPlayer ? 1.0 : 1.5, byPlayer ? 1.4 : 1.1, byPlayer ? 1.8 : .5, .7, .55, { ground: true }); };
  U.closeMenu = () => { U.menu = null; U.armed = null; U.inspected = null; };
  U.heroBlocked = (at = null) => { U.heroMark = at; U.heroDeny = 1.3; sfx('uiDeny', CAM.x, CAM.z, .5); };
  U.coinFrom = (x, y, z, value) => {
    if (U.coins.length > 70) { U.goldShown += value; return; }
    const p = proj(x, y, z); U.coins.push({ sx: p.x, sy: p.y, t: 0, T: rr(.55, .8), value, cx: p.x + rr(-60, 60) * U.s, cy: p.y - rr(30, 70) * U.s });
  };

  function plate(x, y, w, h, o = {}) {
    const c = U.ctx, s = U.s; x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    c.fillStyle = o.bd || COLR.bd; c.fillRect(x + s, y, w - 2 * s, h); c.fillRect(x, y + s, w, h - 2 * s);
    c.fillStyle = o.bg || COLR.bg; c.fillRect(x + 2 * s, y + s, w - 4 * s, h - 2 * s); c.fillRect(x + s, y + 2 * s, w - 2 * s, h - 4 * s);
    if (o.hi) { c.fillStyle = o.hi; c.fillRect(x + 2 * s, y + s, w - 4 * s, s); }
  }
  function text(str, x, y, col, o) { return PX.text(U.ctx, str, x, y, U.s, col || COLR.tx, o); }
  const tw = str => PX.measure(str) * U.s;

  let portrait, portraitX, portraitY, portraitSize;
  function initUI() {
    portrait = createHeroPortrait(document.getElementById('battle-portrait'));
    const cv = document.getElementById('hud'); U.ctx = cv.getContext('2d'); U.ctx.imageSmoothingEnabled = false;
    const mk = (seg, col) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((seg + 1) * 6), 3)); const idx = [];
      for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 6; m.seg = seg; R.scene.add(m); return m;
    };
    U.rangeMesh = mk(96, new THREE.Color(1.5, 1.15, .6)); U.padMesh = mk(40, new THREE.Color(2.2, 1.7, .9));
    U.heroRing = mk(32, new THREE.Color(.63, 1.85, 1.32));
    U.inspectRing = mk(32, new THREE.Color(2.4, 1.2, .28));
    U.touch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    const D = () => R.dpr || 1, pos = e => [e.clientX * D(), e.clientY * D()];
    // The HUD is painted over the canvas (pointer-events:none). Native DOM controls
    // outside the canvas must keep their normal pointerdown/focus behavior.
    const surface = R.canvas;
    surface.addEventListener('mousedown', e => { if (e.button === 2 || e.button === 1) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
    surface.addEventListener('pointerdown', e => {
      if (BATTLE_SETTINGS.active) return;
      const [x, y] = pos(e); U.touch = e.pointerType !== 'mouse'; U.mx = x; U.my = y; U.inside = true; U.gp.active = false;
      U.ptrs.set(e.pointerId, { x, y, x0: x, y0: y, btn: e.button });
      audioGesture();
      CAM.za = null;
      if (e.pointerType === 'mouse' && e.button === 2) {
        const g = U.gest = { mode: 'right', hud: !!btnAt(x, y) || hudAt(x, y) }; U.press = null;
        // Lock the enemy on press, but issue no order if this becomes a camera pan.
        const hero = selectedHero();
        if (hero && !g.hud && !PARTY_PANEL.postAt(x, y)) {
          const actor = pickActor(x, y);
          if (canOrderHeroAttack(hero, actor)) g.attack = actor;
        }
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (e.pointerType === 'mouse' && e.button === 1) {
        U.gest = { mode: btnAt(x, y) || hudAt(x, y) ? 'blocked' : 'orbit' };
        U.press = null; e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (U.ptrs.size === 1) {
        const b = btnAt(x, y);
        U.gest = { mode: 'tap', hud: !!b || hudAt(x, y), btn: b };
        U.press = b ? b.id : null;
      }
      else if (U.ptrs.size === 2) { const [a, b] = [...U.ptrs.values()]; U.gest = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; U.press = null; }
      e.preventDefault();
    }, { capture: true, passive: false });
    window.addEventListener('pointermove', e => {
      const [x, y] = pos(e), p = U.ptrs.get(e.pointerId);
      if (BATTLE_SETTINGS.active || PARTY_PANEL.active) return;
      if (e.pointerType === 'mouse' || p) {
        U.touch = e.pointerType !== 'mouse'; U.mx = x; U.my = y;
        U.inside = !!p || e.target === surface; U.gp.active = false;
      }
      if (!p) return;
      // A mouseup can be lost outside the window. Hover must never resume a drag.
      if (e.pointerType === 'mouse' && e.buttons === 0) { finishPointer(e, false); return; }
      const g = U.gest;
      if (g?.mode === 'right' && Math.hypot(x - p.x0, y - p.y0) > 6 * D()) {
        g.mode = g.hud ? 'blocked' : 'pan';
        p.x = p.x0; p.y = p.y0;
      }
      if (g && g.mode === 'orbit') {
        const sensitivity = BATTLE_SETTINGS.camera.orbit * .75 / D();
        camOrbit(-(x - p.x) * .007 * sensitivity, (y - p.y) * .0055 * sensitivity);
        p.x = x; p.y = y; return;
      }
      if (g && g.mode === 'pinch' && U.ptrs.size >= 2) {
        p.x = x; p.y = y; const [a, b] = [...U.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        camPan(cx - g.cx, cy - g.cy); camZoomAt(d / g.d, cx, cy); g.d = d; g.cx = cx; g.cy = cy; return;
      }
      if (g && g.mode === 'tap' && !g.hud && Math.hypot(x - p.x0, y - p.y0) > (U.touch ? 10 : 6) * D()) {
        g.mode = e.pointerType === 'mouse' && p.btn === 0 ? 'box' : 'pan'; U.press = null;
        if (g.mode === 'box') { g.x0 = p.x0; g.y0 = p.y0; }
      }
      if (g?.mode === 'box') { g.x = x; g.y = y; }
      if (g && g.mode === 'pan') camPan(x - p.x, y - p.y);
      p.x = x; p.y = y;
    });
    const finishPointer = (e, allowTap) => {
      const p = U.ptrs.get(e.pointerId); if (!p) return; U.ptrs.delete(e.pointerId); audioGesture(); U.keepAwake();
      const g = U.gest;
      if (U.ptrs.size === 0) {
        const [x, y] = pos(e), dragged = Math.hypot(x - p.x0, y - p.y0) > 6 * D();
        if (allowTap && g && !BATTLE_SETTINGS.active) {
          if (g.mode === 'tap') onTap(x, y, g.btn);
          else if (g.mode === 'right' && !dragged && !g.hud && !btnAt(x, y) && !hudAt(x, y)) orderHeroAt(x, y, g.attack);
          else if (g.mode === 'box') selectHeroBox(p.x0, p.y0, x, y);
        }
        U.gest = null; U.press = null; U.inside = !U.touch && allowTap && !PARTY_PANEL.active && !BATTLE_SETTINGS.active;
      }
      else if (g && g.mode === 'pinch') U.gest = { mode: 'pan' };
    };
    // Finish a canvas gesture even when released over a control that stops bubbling.
    window.addEventListener('pointerup', e => finishPointer(e, e.target === surface), true);
    window.addEventListener('pointercancel', e => finishPointer(e, false), true);
    window.addEventListener('pointerleave', () => { if (!U.ptrs.size) U.inside = false; });
    document.addEventListener('mouseleave', () => { if (!U.ptrs.size) U.inside = false; });
    surface.addEventListener('wheel', e => {
      if (BATTLE_SETTINGS.active) return;
      const [x, y] = pos(e), d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      camZoomTo(camZoomNow() * Math.exp(-clamp(d, -160, 160) * (e.ctrlKey ? .012 : .0024)), x, y, 16);
      e.preventDefault();
    }, { passive: false });
    const stop = e => { if (e.target === surface && e.cancelable) e.preventDefault(); };
    for (const ev of ['touchmove', 'touchcancel', 'dblclick', 'gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, stop, { passive: false });
    document.addEventListener('touchstart', e => {
      if (e.target !== surface) return;
      stop(e); const n = e.touches.length;
      if (n < U.ptrs.size) { const keys = [...U.ptrs.keys()]; for (let i = 0; i < keys.length - n; i++) U.ptrs.delete(keys[i]); if (U.ptrs.size <= 1) { const p = [...U.ptrs.values()][0]; U.gest = p ? { mode: 'tap', hud: !!btnAt(p.x, p.y) || hudAt(p.x, p.y) } : null; } }
    }, { passive: false });
    document.addEventListener('touchend', e => {
      if (e.target !== surface) return;
      audioGesture(); stop(e);
      if (!e.touches.length && U.ptrs.size) setTimeout(() => { if (U.ptrs.size) U.dropTouches(); }, 80);
    }, { passive: false });
    if (window.visualViewport) for (const ev of ['resize', 'scroll']) window.visualViewport.addEventListener(ev, fixPageZoom);
    try {
      U.showFps = localStorage.getItem('cinderwatch.fps') === '1';
      if (HASH.fps !== undefined) U.showFps = HASH.fps !== '0';
      G.best = +localStorage.getItem('cinderwatch.best') || 0;
    } catch (e) {}
    window.addEventListener('keyup', e => { U.keys.delete(e.code); });
    window.addEventListener('blur', () => { U.keys.clear(); U.inside = false; });
    surface.addEventListener('contextmenu', e => { e.preventDefault(); e.stopImmediatePropagation(); }, { capture: true, passive: false });
    window.addEventListener('keydown', e => {
      if (surface.inert || BATTLE_SETTINGS.active || PARTY_PANEL.active || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('button, input, select, textarea, a[href], [contenteditable=true]')) return;
      if ((PAN[e.code] || ROT[e.code]) && !e.ctrlKey && !e.metaKey && !e.altKey) { U.keys.add(e.code); e.preventDefault(); }
      if (e.repeat) return; audioGesture(); U.keepAwake(); U.touch = false;
      const k = e.key;
      if (!e.altKey && !e.ctrlKey && !e.metaKey && (e.code==='KeyI' || e.code==='KeyT') && G.party) {
        if(e.code==='KeyI') PARTY_PANEL.pack(); else PARTY_PANEL.talkNearest();
        e.preventDefault(); return;
      }
      if (k >= '1' && k <= '9' && +k <= TOWER_KINDS.length) { pickKind(TOWER_KINDS[+k - 1]); e.preventDefault(); }
      else if (k === ' ' || k === 'Enter') { callWave(); e.preventDefault(); }
      else if (k === 'Escape') {
        if (U.menu || U.armed || U.heroSelected || U.inspected) selectHero(null);
        else BATTLE_SETTINGS.open();
      }
      else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey && selectedHero()?.def.ability) { activateSelectedAbility(); e.preventDefault(); }
      else if (k === 'h' || k === 'H') { const h = liveHero(); if (h) { selectHero(h); CAM.za = null; camGrab(); clampCamPos(h.x, h.z, CAM.mzoom); } }
      else if (k === 'u' || k === 'U') { const t = (U.menu && U.menu.tower) || (U.hover && U.hover.tower); if (t) { touchInput(); doUpgrade(t); } }
      else if (k === 'x' || k === 'X' || k === 'Delete' || k === 'Backspace') { const t = U.menu && U.menu.tower; if (t) { touchInput(); if (U.menu.sellArm) doSell(t); else { U.menu.sellArm = true; sfx('uiHover', t.x, t.z, .8); } } }
      else if (k === 'p' || k === 'P') { togglePause(); }
      else if (k === 'Tab') { cycleSpeed(); e.preventDefault(); }
      else if (k === '0') { camReset(); }
      else if (k === 'm' || k === 'M') { setMute(!AU.muted); }
      else if (k === '+' || k === '=') { camZoomBy(1.4); }
      else if (k === '-' || k === '_') { camZoomBy(1 / 1.4); }
      else if (k === 'c' || k === 'C') { toggleCommand(); }
      else if (k === 'f' || k === 'F' || k === 'Home') { camReset(); }
      else if (k === 'l' || k === 'L') { BATTLE_SETTINGS.open(1); }
      else if (e.code === 'F3' || e.code === 'Backquote') { toggleFps(); e.preventDefault(); }
    });
  }
  const PAN = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1] };
  const ROT = { KeyQ: -1, KeyE: 1 };
  function togglePause() { G.paused = !G.paused; sfx('uiClick', CAM.x, CAM.z, .6); }
  function cycleSpeed() { G.speed = G.speed % 3 + 1; if (G.paused) G.paused = false; sfx('uiClick', CAM.x, CAM.z, .6); }
  function toggleFps() { U.setFps(!U.showFps); sfx('uiClick', CAM.x, CAM.z, .6); buzz(8); }
  U.setFps = on => { U.showFps = !!on; try { localStorage.setItem('cinderwatch.fps', U.showFps ? '1' : '0'); } catch (e) {} };
  U.sawMonster = type => { if (G.seen[type]) return; G.seen[type] = 1; if (I18N.mon(type).tip && U.tips.length < 4) U.tips.push(type); };
  U.keepAwake = () => { try { if (navigator.wakeLock && !document.hidden && (!U.wake || U.wake.released)) navigator.wakeLock.request('screen').then(w => { U.wake = w; }, () => {}); } catch (e) {} };
  U.dropTouches = () => { U.ptrs.clear(); U.gest = null; U.press = null; if (U.touch) U.inside = false; };
  U.suspendInput = () => {
    U.dropTouches(); U.keys.clear(); U.lastTap.t = -9;
    U.closeMenu(); U.hover = null; U.hotBtn = null; U.inside = false;
    U.hoverActor = null; focusFrozenModel(null); setCursor('default');
    U.padMesh.visible = U.rangeMesh.visible = U.inspectRing.visible = false;
    U.gp.active = false; U.gp.waitNeutral = true; CAM.za = null;
  };
  function fixPageZoom() {
    const vv = window.visualViewport, m = document.getElementById('vp'); if (!vv || !m || Math.abs(vv.scale - 1) < .02) { U.vvN = 0; return; }
    const now = performance.now(); if (now - U.vvT < 250 || U.vvN > 12) return; U.vvT = now; U.vvN++;
    const c = 'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
    m.setAttribute('content', c + ',shrink-to-fit=no'); setTimeout(() => { m.setAttribute('content', c); try { window.scrollTo(0, 0); } catch (e) {} resizeRenderer(); }, 40);
  }
  function setMute(b) { AU.setMuted(b); try { localStorage.setItem('cinderwatch.muted', b ? '1' : '0'); } catch (e) {} }
  function fullscreenOK() { const d = document; return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled) && !(window.navigator.standalone); }
  function isFull() { const d = document; return !!(d.fullscreenElement || d.webkitFullscreenElement); }
  function toggleFull() {
    const d = document, el = d.documentElement;
    try { if (isFull()) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else { const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } } catch (e) {}
  }
  U.setMute = setMute; U.fullscreenOK = fullscreenOK; U.toggleFull = toggleFull;
  function buzz(p) { if (U.touch && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
  function inRect(r, x, y, min = 0) {
    if (!r) return false; const m = min * (R.dpr || 1), mw = Math.max(0, m - r.w) / 2, mh = Math.max(0, m - r.h) / 2;
    return x >= r.x - mw && x <= r.x + r.w + mw && y >= r.y - mh && y <= r.y + r.h + mh;
  }
  function btnAt(x, y) { const m = U.touch ? 44 : 0; for (const b of U.btns) if (inRect(b, x, y, m)) return b; for (const b of U.hud) if (inRect(b, x, y, m)) return b; return null; }
  function hudAt(x, y) { return inRect(U.menuRect, x, y) || inRect(U.statusRect, x, y) || inRect(U.waveRect, x, y) || inRect(U.heroRect, x, y) || inRect(U.inspectRect, x, y); }
  function liveHero() { return G.phase === 'play' && G.hero && !G.hero.dead ? G.hero : null; }
  function selectedHero() { const h = liveHero(); return h && U.heroSelected === h ? h : null; }
  function activateSelectedAbility() {
    const h=selectedHero(); if(h && !G.paused) return h.def.ability?.activate(h);
  }
  function heroBounds() {
    const h = liveHero();
    if (!h || !inView(h.x, h.y + .8, h.z, 1.8)) return null;
    const foot = proj(h.x, h.y, h.z), head = proj(h.x, h.y + 1.60 * h.scale, h.z);
    const pad = 5 * (R.dpr || 1), half = Math.max(pad * 1.75, Math.abs(foot.y - head.y) * .38);
    return { x: foot.x - half, y: head.y - pad, w: half * 2, h: foot.y - head.y + pad * 2 };
  }
  function selectHero(h) {
    U.heroSelected = h; U.closeMenu(); U.heroDeny = 0; U.lastTap.t = -9;
    if (h) sfx('uiClick', h.x, h.z, .45);
  }
  function selectHeroBox(x0, y0, x1, y1) {
    const box = heroBounds(), left = Math.min(x0, x1), right = Math.max(x0, x1), top = Math.min(y0, y1), bottom = Math.max(y0, y1);
    selectHero(box && box.x < right && box.x + box.w > left && box.y < bottom && box.y + box.h > top ? liveHero() : null);
  }
  function inspectable(u) {
    return !u.dead && !u.gone && u.hp > 0 && (u.isMan || u.vis);
  }
  // Click and hover share the same body test. The orthographic camera has no
  // roll: reject by screen X before looking up height or projecting screen Y.
  function pickActor(x, y) {
    if (G.phase !== 'play') return null;
    const matrix = R.cam.projectionMatrix.elements, view = R.cam.matrixWorldInverse.elements;
    const px = matrix[0] * R.dw * .5, py = matrix[5] * R.dh * .5;
    const cx = x - R.dw * .5 - px * view[12], cy = y - R.dh * .5 + py * view[13];
    const slop = (U.touch ? 13 : 5) * (R.dpr || 1);
    const h = liveHero();
    let best = null, score = Infinity;
    function test(u) {
      const dx = Math.abs(cx - px * (u.x * view[0] + u.z * view[8]));
      if (dx > Math.max(slop, px * u.rad * 1.4)) return;
      const height = (u === h ? 1.6 : u.def.top ? u.def.top / u.def.scale : 1.55) * u.scale;
      const half = height * py * view[5] * .5;
      const dy = Math.abs(cy + py * (u.x * view[1] + u.y * view[5] + u.z * view[9]) + half);
      if (dy > half + slop) return;
      const d = dx * dx + dy * dy * .25 + Math.max(0, dy - half) ** 2;
      if (d < score) { best = u; score = d; }
    }
    if (h) test(h);
    for (const f of G.men) if (inspectable(f)) test(f);
    for (const m of G.mons) if (inspectable(m)) test(m);
    return best;
  }
  function groundAtScreen(x, y) {
    const cam = R.cam;
    _o.set(x / R.dw * 2 - 1, 1 - y / R.dh * 2, -1).unproject(cam); cam.getWorldDirection(_d);
    return pickGroundSurface(G.B, _o, _d);
  }
  function orderHeroAt(x, y, attack) {
    const h = selectedHero(); if (!h) return;
    if (attack) {
      if (!heroAttackEnemy(attack)) return;
      U.closeMenu(); U.heroDeny = 0; U.lastTap.t = -9;
      U.heroMark = { h, attack: h.attackOrder, t: HERO_MARK_TIME };
      sfx('uiClick', attack.x, attack.z, .55);
      return;
    }
    const p = groundAtScreen(x, y);
    const goal = p && heroMoveTo(p.x, p.z);
    if (!goal) { U.heroBlocked({ h, goal: null, at: p, x, y, t: HERO_MARK_TIME }); return; }
    U.heroMark = { h, goal, order: h.order, t: HERO_MARK_TIME }; U.heroDeny = 0;
    cacheHeroRoute(U.heroMark, h.order);
    sfx('uiClick', goal.x, goal.z, .55);
  }
  function cacheHeroRoute(mark, order) {
    // Follow the movement waypoints, sampling the floor once per order for slopes,
    // bridges and stone steps. Never run another search just to draw the preview.
    // For attacks join the last bend to the live target, not its old position.
    const { h, goal } = mark, B = G.B;
    mark.path = order.path;
    const path = goal ? order.path : order.path.slice(0, -1);
    let total = 0, a = h;
    for (const p of path) { total += Math.hypot(p.x - a.x, p.z - a.z); a = p; }
    const spacing = Math.max(.65, total / 280);
    let start = { x: h.x, y: h.y, z: h.z };
    mark.route = path.map((p, i) => {
      const dx = p.x - start.x, dz = p.z - start.z, len2 = dx * dx + dz * dz;
      const end = i === order.path.length - 1 ? goal : { ...p, y: groundFloor(B, p.x, p.z, h.rad) };
      const points = [], n = Math.ceil(Math.sqrt(len2) / spacing);
      for (let j = 1; j < n; j++) {
        const t = j / n, x = start.x + dx * t, z = start.z + dz * t, y = groundFloor(B, x, z, h.rad);
        points.push({ x, y: Number.isFinite(y) ? y : lerp(start.y, end.y, t), z, t });
      }
      points.push({ x: end.x, y: end.y, z: end.z, t: 1 });
      const seg = { x: start.x, z: start.z, dx, dz, len2, points }; start = end; return seg;
    });
  }
  PX.registerIcon('moveTrail', [
    '.oo.',
    'oMMo',
    'ommo',
    '.oo.',
  ]);
  PX.registerIcon('attackTrail', [
    '.oo.',
    'oEEo',
    'orro',
    '.oo.',
  ]);
  // Double-resolution pixel art: a half-pixel dark rim around a 1.5-pixel core.
  const moveBracket = [
    '.................',
    '.........ooooooo.',
    '......oooMMMMMMMo',
    '....ooMMMMMMMMMMo',
    '...oMMMMMMMMMMMMo',
    '..oMMMMMMooooooo.',
    '.oMMMMMoo........',
    '.oMMMoo..........',
    '.oMMMo...........',
    '.oMMMo...........',
    '..ooo............',
  ];
  PX.registerIcon('moveBracket', moveBracket);
  PX.registerIcon('attackBracket', moveBracket.map(row => row.replace(/M/g, 'E')));
  PX.registerIcon('attackSword', [
    '....ooo....',
    '...oYGGo...',
    '....oro....',
    '.oo.oro.oo.',
    'oYYoooooYGo',
    'oGGYYEYYGGo',
    '.ooorErooo.',
    '...oYERo...',
    '...oYERo...',
    '...oYERo...',
    '...oREro...',
    '...oREro...',
    '....oEo....',
    '.....o.....',
  ]);
  // The arrow points down at the destination, independent of the approach direction.
  PX.registerIcon('moveArrow', [
    '...ooooo...',
    '...oMMMo...',
    '...oMMmo...',
    '...oMMmo...',
    'ooooMMmoooo',
    'oMMMMMMMMMo',
    '.oMMMMMmmo.',
    '..oMMMmmo..',
    '...oMmmo...',
    '....omo....',
    '.....o.....',
  ]);
  PX.registerIcon('moveBlocked', [
    '.oo.....oo.',
    'oRRo...oRRo',
    'oRRro.oRRro',
    '.oRRroRRro.',
    '..oRRrrro..',
    '...orrro...',
    '..oRrrrro..',
    '.oRrrorrro.',
    'oRrro.orrro',
    'orro...orro',
    '.oo.....oo.',
  ]);
  function drawOrderSignal(c, pix, mark, groundY, scale, alpha) {
    // Translate the brackets rather than stretching their pixels on each beat.
    const target = mark.attack?.target, age = HERO_MARK_TIME - mark.t;
    const lift = .5 + .5 * Math.cos(TAU * age / .46);
    const spread = 1.5 * lift + 1.25 * (1 - smooth(0, .24, age));
    const bracket = target ? 'attackBracket' : 'moveBracket';
    const x = -(10 + spread) * pix * 2, y = -(7 + .62 * spread) * pix * 2;
    c.globalAlpha = alpha;
    c.save();
    c.scale(.5, .5 * Math.max(.44, Math.sin(CAM.elev)) / .62);
    PX.icon(c, bracket, x, y, pix);
    c.scale(-1, 1); PX.icon(c, bracket, x, y, pix);
    c.scale(1, -1); PX.icon(c, bracket, x, y, pix);
    c.scale(-1, 1); PX.icon(c, bracket, x, y, pix);
    c.restore();
    // Keep the sword clear of the model and its nameplate, even for flyers.
    const icon = target ? 'attackSword' : 'moveArrow', [w, h] = PX.iconSize(icon);
    let tip = -(1 + 6 * lift) * pix;
    if (target) {
      const bar = proj(target.x, monsterBarY(target), target.z);
      const top = bar.y - (target.def.boss ? PX.LINE * U.s + 3 * pix : pix);
      tip += (top - groundY) / scale;
    }
    PX.icon(c, icon, -w * pix / 2, tip - h * pix, pix);
  }
  function drawHeroMark(c, pix) {
    const m = U.heroMark;
    if (!m || m.h !== liveHero()) return;
    const alpha = sat(m.t / .3);
    // Follow the rendered zoom, not the wheel destination. Keep a readable
    // minimum at map scale and leave room for the targeted unit up close.
    const scale = clamp(1 + (CAM.zoom - 1) * .6, .75, 2.2);
    const project = p => proj(p.x, p.y + .05, p.z);
    const target = m.attack?.target, at = target || m.goal || m.at;
    const p = target?.fly ? proj(at.x, visibleGroundHeight(G.B, at.x, at.z) + .05, at.z)
      : at ? project(at) : { x: m.x, y: m.y };
    c.save();
    // HUD projection intentionally shows the route through roofs, arches and props.
    const h = m.h, order = h.order;
    if (target || (m.goal && order === m.order)) {
      const trail = target ? 'attackTrail' : 'moveTrail';
      // Measure back from the destination so the dots stay put as the hero walks.
      const feet = project(h), step = 5.5 * pix, pad = 2 * pix;
      let a = p, next = 14 * pix * scale;
      c.globalAlpha = alpha * .66;
      function trailTo(b) {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
        for (; next <= len; next += step) {
          const t = next / len, x = a.x + dx * t, y = a.y + dy * t;
          if (x < -pad || x > R.dw + pad || y < -pad || y > R.dh + pad) continue;
          if ((x - feet.x) ** 2 + (y - feet.y) ** 2 < step * step) continue;
          PX.icon(c, trail, x - pad, y - pad, pix);
        }
        next -= len; a = b;
      }
      // A pursuit can replace its path or enter direct combat while the mark is up.
      if (order) {
        if (m.path !== order.path) cacheHeroRoute(m, order);
        const i0 = order.at, seg = m.route[i0];
        const passed = seg?.len2 ? ((h.x - seg.x) * seg.dx + (h.z - seg.z) * seg.dz) / seg.len2 : 0;
        for (let i = m.route.length - 1; i >= i0; i--) {
          const points = m.route[i].points;
          for (let j = points.length - 1; j >= 0; j--) {
            if (i === i0 && points[j].t <= passed) break;
            trailTo(project(points[j]));
          }
        }
      }
      trailTo(feet);
    }
    c.translate(Math.round(p.x), Math.round(p.y));
    c.scale(scale, scale);
    if (target || m.goal) drawOrderSignal(c, pix, m, p.y, scale, alpha);
    else {
      c.globalAlpha = alpha * .92;
      PX.icon(c, 'moveBlocked', -5.5 * pix, -5.5 * pix, pix);
    }
    c.restore();
  }
  function callWave() { touchInput(); if (callWaveEarly()) { sfx('uiClick', CAM.x, CAM.z, .8); buzz(10); } else sfx('uiDeny', CAM.x, CAM.z, .5); }
  function audioGesture() { if (!AU.ready) AU.unlock(); }
  function touchInput() { U.manual = true; }
  function toggleCommand() { U.setManual(!U.manual); sfx('uiClick', CAM.x, CAM.z, .8); }
  function deny() { U.deny = 1; sfx('uiDeny', CAM.x, CAM.z, .6); buzz([18, 40, 18]); }
  function doBuild(pad, kind) { touchInput(); if (buildTower(pad, kind, true)) { sfx('uiClick', pad.x, pad.z, .8); buzz(12); U.menu = null; U.armed = null; return true; } deny(); return false; }
  function doUpgrade(t) { if (upgradeTower(t, true)) { sfx('uiClick', t.x, t.z, .8); buzz(12); U.menu = null; return true; } deny(); return false; }
  function doSell(t) { if (sellTower(t)) { U.menu = null; return true; } return false; }
  function pickKind(kind) {
    touchInput();
    U.inspected = null;
    if (U.menu && U.menu.pad && !U.menu.pad.tower) { doBuild(U.menu.pad, kind); return; }
    if (U.hover && !U.hover.tower) { doBuild(U.hover.pad, kind); return; }
    if (U.gp.active && U.gp.sel >= 0 && !G.B.pads[U.gp.sel].tower) { doBuild(G.B.pads[U.gp.sel], kind); return; }
    U.armed = U.armed === kind ? null : kind; U.menu = null; sfx('uiHover', CAM.x, CAM.z, .7);
  }
  function pickPad(mx, my) {
    if (!G.B || G.phase !== 'play') return null;
    const cam = R.cam; _o.set(mx / R.dw * 2 - 1, 1 - my / R.dh * 2, -1).unproject(cam); cam.getWorldDirection(_d);
    let best = null, bd = 1e9; const slop = U.touch ? clamp(24 * (R.viewW || 40) / (R.cssW || 800), 1.55, 2.3) : 1.55;
    for (const pad of G.B.pads) {
      const top = pad.tower ? Math.min(3.4, pad.tower.mounts ? pad.tower.mounts.top : 2) : .1;
      for (let h = 0; h <= top; h += .6) {
        const t = (pad.y + h - _o.y) / _d.y, x = _o.x + _d.x * t, z = _o.z + _d.z * t, d = Math.hypot(x - pad.x, z - pad.z), r = h === 0 ? slop : slop - .55;
        if (d < r && d + h * .01 < bd) { bd = d; best = pad; }
      }
    }
    return best ? { pad: best, tower: best.tower } : null;
  }
  function onTap(x, y, held) {
    const now = performance.now();
    const b = held && inRect(held, x, y, U.touch ? 44 : 8) ? held : btnAt(x, y); if (b) { if (!b.hud) touchInput(); b.fn(); return; }
    if (hudAt(x, y)) return;
    const post = PARTY_PANEL.postAt(x, y);
    if (post) { PARTY_PANEL.approach(post); return; }
    const actor = pickActor(x, y);
    if (actor) {
      if (actor === G.hero) selectHero(actor);
      else {
        selectHero(null); U.inspected = actor;
        sfx('uiClick', actor.x, actor.z, .45);
      }
      return;
    }
    const h = pickPad(x, y);
    if (U.touch && selectedHero() && !h && !U.menu && !U.armed) { orderHeroAt(x,y); return; }
    U.heroSelected = U.inspected = null;
    if (h) {
      touchInput(); U.lastTap.t = -9;
      if (!h.tower && U.armed) { doBuild(h.pad, U.armed); return; }
      if (U.menu && U.menu.pad === h.pad) { U.menu = null; return; }
      U.menu = { pad: h.pad, tower: h.tower, t: 0, focus: 0, sel: null, sellArm: false }; U.armed = null; sfx('uiHover', h.pad.x, h.pad.z, .9); buzz(6); return;
    }
    if (U.menu || U.armed) { U.menu = null; U.armed = null; U.lastTap.t = -9; return; }
    if (now - U.lastTap.t < 330 && Math.hypot(x - U.lastTap.x, y - U.lastTap.y) < 40 * (R.dpr || 1)) { U.lastTap.t = -9; if (CAM.man && CAM.mzoom > 1.3) camReset(); else camZoomTo(Math.max(1.9, (CAM.man ? CAM.mzoom : CAM.zoom) * 1.6), x, y); }
    else { U.lastTap.t = now; U.lastTap.x = x; U.lastTap.y = y; }
  }
  function setRing(mesh, cx, cz, radius, width, flatY) {
    if (mesh._B === G.B && mesh._cx === cx && mesh._cz === cz && mesh._r === radius && mesh._w === width && mesh._y === flatY) { mesh.visible = true; return; }
    mesh._B = G.B; mesh._cx = cx; mesh._cz = cz; mesh._r = radius; mesh._w = width; mesh._y = flatY;
    const P = mesh.geometry.attributes.position, a = P.array, H = G.B.heightAt, n = mesh.seg;
    for (let i = 0; i <= n; i++) { const t = i / n * TAU, c = Math.cos(t), s = Math.sin(t); for (let k = 0; k < 2; k++) { const r = radius + (k ? width : 0), x = cx + c * r, z = cz + s * r, o = (i * 2 + k) * 3; a[o] = x; a[o + 1] = (flatY ?? H(x, z)) + .08; a[o + 2] = z; } }
    P.needsUpdate = true; mesh.visible = true;
  }
  function pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp || !G.B || G.phase !== 'play') return;
    const st = U.gp, b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), was = i => !!st.prev[i], hit = i => b(i) && !was(i);
    let ax = (Math.abs(gp.axes[0]) > .5 ? Math.sign(gp.axes[0]) : 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), ay = (Math.abs(gp.axes[1]) > .5 ? Math.sign(gp.axes[1]) : 0) + (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
    if (st.waitNeutral) {
      if (ax || ay || gp.buttons.some(button => button.pressed)) return;
      st.waitNeutral = false; st.prev.length = 0;
    }
    st.t -= dt;
    if ((ax || ay) && st.t <= 0) {
      st.t = .22; st.active = true; touchInput(); audioGesture();
      if (U.menu) { const n = U.btns.length || 1; U.menu.focus = ((U.menu.focus + (ax || ay)) % n + n) % n; sfx('uiHover', CAM.x, CAM.z, .6); }
      else {
        const P = G.B.pads; if (st.sel < 0) st.sel = 0; const cur = proj(P[st.sel].x, P[st.sel].y, P[st.sel].z); let best = -1, bs = 1e9;
        P.forEach((p, i) => { if (i === st.sel) return; const q = proj(p.x, p.y, p.z), dx = q.x - cur.x, dy = q.y - cur.y, along = dx * ax + dy * ay; if (along <= 4) return; const off = Math.abs(-dx * ay + dy * ax), sc = along + off * 2.2; if (sc < bs) { bs = sc; best = i; } });
        if (best >= 0) { st.sel = best; sfx('uiHover', CAM.x, CAM.z, .6); }
      }
    }
    if (!ax && !ay) st.t = 0;
    if (hit(0)) { touchInput(); audioGesture(); st.active = true; if (st.sel < 0) st.sel = 0; if (U.menu) { const bt = U.btns[U.menu.focus]; if (bt) bt.fn(); } else { selectHero(null); const pad = G.B.pads[st.sel]; U.menu = { pad, tower: pad.tower, t: 0, focus: 0, sel: null, sellArm: false }; sfx('uiHover', pad.x, pad.z, .9); } }
    if (hit(1)) { U.closeMenu(); touchInput(); }
    if (hit(2)) { const pad = st.sel >= 0 ? G.B.pads[st.sel] : null; if (pad && pad.tower) { touchInput(); doUpgrade(pad.tower); } }
    if (hit(3) || hit(9)) callWave();
    for (let i = 0; i < 16; i++) st.prev[i] = b(i);
  }

  // Apply keyboard rotation before projecting the camera used for picking.
  U.updateCameraKeys = hudDt => {
    if (BATTLE_SETTINGS.active || PARTY_PANEL.active) return;
    if (U.keys.size) {
      let kx = 0, ky = 0, kr = 0;
      for (const k of U.keys) {
        if (PAN[k]) { kx += PAN[k][0]; ky += PAN[k][1]; }
        if (ROT[k]) kr += ROT[k];
      }
      if (kx || ky) {
        const distance = R.dh * .9 * hudDt * BATTLE_SETTINGS.camera.pan;
        CAM.za = null; camPan(kx * distance, ky * distance);
      }
      if (kr) { CAM.za = null; camOrbit(kr * 1.8 * hudDt * BATTLE_SETTINGS.camera.yaw, 0); }
    }
  };

  function update(dt, hudDt = dt) {
    if (BATTLE_SETTINGS.active || PARTY_PANEL.active) return;
    U.hurt = Math.max(0, U.hurt - dt * 1.6); U.goldBump = Math.max(0, U.goldBump - dt * 5);
    U.deny = Math.max(0, U.deny - dt * 3); U.titleT += dt;
    const dpr = R.dpr || 1;
    U.s = Math.max(2, Math.round(clamp(Math.min(R.cssH / 430, R.cssW / 225), 1.6, 4) * dpr));
    if (U.tip) { U.tip.t += dt; if (U.tip.t > 5.2) U.tip = null; } else if (U.tips.length && U.titleT > 7.5) U.tip = { type: U.tips.shift(), t: 0 };
    if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > .02) fixPageZoom();
    pollGamepad(dt);
    if (U.menu) { U.menu.t += dt; if ((U.menu.tower && !U.menu.tower.alive) || G.phase !== 'play') U.menu = null; else if (U.menu.pad.tower !== U.menu.tower) U.menu.tower = U.menu.pad.tower; }
    if (G.phase !== 'play') U.armed = null;
    if (U.goldShown > G.gold) U.goldShown = G.gold;
    if (!U.coins.length && U.goldShown < G.gold) U.goldShown = Math.min(G.gold, U.goldShown + Math.max(1, (G.gold - U.goldShown) * 6 * dt));
    const hero = selectedHero();
    if (!liveHero()) U.heroSelected = null;
    if (hero) setRing(U.heroRing, hero.x, hero.z, .47, .065, hero.y);
    else U.heroRing.visible = false;
    const u = U.inspected;
    if (u && (hero || G.phase !== 'play' || !inspectable(u))) U.inspected = null;
    U.heroDeny = Math.max(0, U.heroDeny - hudDt);
    const mark = U.heroMark;
    if (mark && (mark.h !== liveHero() || (mark.t -= hudDt) <= 0 ||
      (mark.attack && (mark.attack !== mark.h.attackOrder || !canOrderHeroAttack(mark.h, mark.attack.target))))) U.heroMark = null;
    // The solid lock ring takes over after the four-part signal fades.
    const marked = U.inspected || (!U.heroMark?.attack && hero?.attackOrder?.target);
    if (marked && inspectable(marked)) setRing(U.inspectRing, marked.x, marked.z, Math.max(.37, marked.rad + .12), .07, marked.y);
    else U.inspectRing.visible = false;
  }

  function setCursor(name) {
    if (U.cursor === name) return;
    U.cursor = name;
    R.canvas.style.cursor = `var(--cursor-${name}, ${name === 'attack' ? 'crosshair' : name})`;
  }
  // Run once after camera projection, even at 3x speed or while paused.
  U.updateHover = (submitting = false) => {
    if (BATTLE_SETTINGS.active || PARTY_PANEL.active) return;
    U.panning = U.gest?.mode === 'pan' || U.gest?.mode === 'orbit';
    const box = U.gest?.mode === 'box';
    const mouse = U.inside && !U.touch && !U.gp.active && !U.panning && !box;
    const btn = mouse && btnAt(U.mx, U.my);
    const world = mouse && !btn && !hudAt(U.mx, U.my) && G.phase === 'play';
    const post = world && PARTY_PANEL.postAt(U.mx, U.my, !submitting);
    U.hoverActor = world ? post || pickActor(U.mx, U.my) : null;
    U.hover = world && !U.hoverActor ? pickPad(U.mx, U.my) : null;
    if (submitting) prepareModelFocus(U.hoverActor, .22);
    else focusFrozenModel(U.hoverActor, .22);
    const attack = U.hoverActor && !post && canOrderHeroAttack(selectedHero(), U.hoverActor);
    setCursor(U.panning ? 'grabbing' : box ? 'crosshair' : attack ? 'attack' : btn || U.hoverActor || U.hover ? 'pointer' : 'default');

    const tgt = U.menu ? U.menu : (U.gp.active && U.gp.sel >= 0 && G.phase === 'play' ? { pad: G.B.pads[U.gp.sel], tower: G.B.pads[U.gp.sel].tower } : U.hover);
    if (tgt && G.B && G.phase === 'play') {
      const pad = tgt.pad, pulse = .5 + .5 * Math.sin(G.t * 5);
      setRing(U.padMesh, pad.x, pad.z, 1.5, .1); U.padMesh.material.opacity = .45 + .25 * pulse;
      let range = 0; if (tgt.tower) range = tgt.tower.range; else { const kind = (U.menu && (U.menu.sel || (U.hotBtn && U.hotBtn.kind))) || U.armed || (U.menu && U.btns[U.menu.focus] && U.gp.active && U.btns[U.menu.focus].kind) || TOWER_KINDS[0]; range = kind && TOWER[kind] ? TOWER[kind].range[0] : 0; }
      setRing(U.rangeMesh, pad.x, pad.z, range, .07); U.rangeMesh.material.opacity = .34;
    } else { U.padMesh.visible = false; U.rangeMesh.visible = false; }
  };

  function drawHeroHbar(c, p, f, pix, cast) {
    c.save(); c.globalAlpha = .96;
    const w = 21 * pix, h = 3 * pix, x = Math.round(p.x - w / 2), y = Math.round(p.y), edge = x - 3 * pix;
    // Teal shield colors, bronze trim and a small flame crest match the Warden.
    c.fillStyle = COLR.dark; c.fillRect(x - 2 * pix, y - 2 * pix, w + 4 * pix, h + 4 * pix);
    c.fillStyle = '#b68c4e'; c.fillRect(x - pix, y - pix, w + 2 * pix, h + 2 * pix);
    c.fillStyle = '#262431'; c.fillRect(x, y, w, h);
    const n = Math.round(w * f);
    if (n > 0) {
      c.fillStyle = f > .28 ? '#4eae9d' : '#d9674a'; c.fillRect(x, y, n, h);
      c.fillStyle = f > .28 ? '#a8e8cd' : '#ffc196'; c.fillRect(x, y, n, pix);
    }
    if (cast>=0) {
      const by=y+h+3*pix;
      c.fillStyle=COLR.dark; c.fillRect(x-pix,by-pix,w+2*pix,4*pix);
      c.fillStyle='#313046'; c.fillRect(x,by,w,2*pix);
      c.fillStyle='#91cfff'; c.fillRect(x,by,Math.round(w*cast),2*pix);
    }
    const cy = y + h / 2;
    const diamond = (r, color) => {
      c.beginPath(); c.moveTo(edge - r, cy); c.lineTo(edge, cy - r); c.lineTo(edge + r, cy); c.lineTo(edge, cy + r); c.closePath();
      c.fillStyle = color; c.fill();
    };
    diamond(4.5 * pix, COLR.dark); diamond(3.5 * pix, '#d4a755'); diamond(2.5 * pix, '#322638');
    c.fillStyle = '#ff954f'; c.fillRect(edge - pix, cy - .5 * pix, 2 * pix, 2 * pix);
    c.fillStyle = '#ffe8a4'; c.fillRect(edge, cy - 1.5 * pix, pix, 2 * pix);
    c.restore();
  }

  function hpLabel(u) {
    return `HP ${Math.max(0,Math.ceil(u.hp-1e-8))}/${Math.ceil(u.maxHp-1e-8)}`;
  }
  function drawInspection(u, left, right, bottom) {
    const c = U.ctx, s = U.s, pad = 5*s, line = PX.LINE*s;
    const d = u.def, level = 'Lv.' + u.level, hp = hpLabel(u);
    const name = u.partyRecord ? PARTY_PANEL.unitName(u.partyRecord) : MON[d.id] === d ? I18N.mon(d.id).name :
      (I18N.lang === 'en' && d.enName) || d.name || d.id;
    const stats = PARTY_PANEL.stat('attackPower', u.stats.attackPower) + ' · ' + PARTY_PANEL.stat('moveSpeed', u.stats.moveSpeed);
    const w = Math.min(right-left-8*s, Math.max(tw(name)+pad+tw(level), tw(hp)+pad, tw(stats))+2*pad);
    const h = 3*line + 4*pad, x = Math.round((left+right-w)/2), y = bottom-h;
    plate(x,y,w,h,{bd:COLR.amber,bg:COLR.bg2});
    c.save(); c.beginPath(); c.rect(x+pad,y+pad,w-2*pad,h-2*pad); c.clip();
    const lx = x+w-pad-tw(level), by = y+2*pad+line;
    text(level,lx,y+pad,COLR.tx);
    c.save(); c.beginPath(); c.rect(x+pad,y+pad,lx-x-pad-2*s,line); c.clip();
    text(name,x+pad,y+pad,COLR.amber); c.restore();
    c.fillStyle = COLR.dark; c.fillRect(x+pad,by,w-2*pad,line+2*s);
    c.fillStyle = u.isMan ? '#37668c' : '#963f42';
    c.fillRect(x+pad,by,Math.round((w-2*pad)*sat(u.hp/u.maxHp)),line+2*s);
    text(hp,x+w/2,by+s,'#fff',{align:'c'});
    text(stats,x+w/2,y+h-pad-line,COLR.tx,{align:'c'});
    c.restore();
    U.inspectRect = {x,y,w,h};
    return y;
  }
  function draw() {
    const c = U.ctx, s = U.s, W = R.dw, H = R.dh, pad = 5 * s, LH = PX.LINE * s;
    c.clearRect(0, 0, W, H); U.btns.length = 0; U.heroRect = null; let hot = null;
    const pix = Math.max(1, Math.round(R.dh / R.ih));
    drawHeroMark(c, pix);
    if(G.phase==='play' && G.party) PARTY_PANEL.drawPosts(c);
    const g = U.gest;
    if (g?.mode === 'box' && G.phase === 'play') {
      const x = Math.min(g.x0, g.x), y = Math.min(g.y0, g.y), w = Math.abs(g.x - g.x0), h = Math.abs(g.y - g.y0);
      c.fillStyle = 'rgba(92,220,174,.14)'; c.fillRect(x, y, w, h);
      c.strokeStyle = '#9fd8bb'; c.lineWidth = Math.max(1, R.dpr || 1); c.strokeRect(x, y, w, h);
    }
    for (const b of G.hbars) {
      const p = proj(b.x, b.y, b.z);
      if (b.hero) {
        const margin = 20 * pix;
        if (p.x > -margin && p.x < W + margin && p.y > -margin && p.y < H + margin) drawHeroHbar(c, p, b.f, pix, b.cast);
        continue;
      }
      const w = (b.boss ? 34 : b.member ? 14 : b.man ? 8 : 9) * pix, h = (b.boss || b.member ? 2 : 1) * pix, x = Math.round(p.x - w / 2), y = Math.round(p.y);
      if (x < -w || x > W || y < 0 || y > H) continue;
      c.globalAlpha = b.f >= .999 ? .4 : .95;
      c.fillStyle = COLR.dark; c.fillRect(x - pix, y - pix, w + 2 * pix, h + 2 * pix);
      c.fillStyle = b.man ? '#7fb6ea' : (b.f > .5 ? '#d9a13c' : b.f > .25 ? '#e0762c' : '#e04a32'); c.fillRect(x, y, Math.max(pix, Math.round(w * b.f)), h);
      c.globalAlpha = 1;
      if (b.boss) text(b.name, p.x, y - LH - 2 * pix, COLR.tx, { align: 'c', outline: COLR.dark });
    }
    const [iL, iT, iR, iB] = R.safe, Wr = W - iR, Hb = H - iB, tch = U.touch;
    const settingsOpen = BATTLE_SETTINGS.active, mouse = U.inside && !tch && !U.panning && !settingsOpen;
    const over = (x, y, w, h) => mouse && U.mx >= x && U.mx <= x + w && U.my >= y && U.my <= y + h;
    const stats = [['flame', '' + G.lives, U.hurt > 0 ? COLR.red : COLR.tx], ['coin', '' + Math.floor(U.goldShown), U.deny > 0 ? COLR.red : (U.goldBump > 0 ? '#ffe2a0' : COLR.tx)]];
    let wS = pad; for (const st of stats) wS += PX.iconSize(st[0])[0] * s + 2 * s + Math.max(tw(st[1]), tw('000')) + 6 * s; wS += pad - 6 * s;
    const hS = 10 * s + pad * 2 - 2 * s, x0 = 5 * s + iL, y0 = 5 * s + iT + U.insetTop;
    U.statusRect = { x: x0, y: y0, w: wS, h: hS };
    plate(x0, y0, wS, hS, U.hurt > 0 ? { bd: COLR.red } : {});
    let x = x0 + pad; const goldPos = { x: 0, y: 0 };
    for (const st of stats) {
      const [iw, ih] = PX.iconSize(st[0]); const iy = y0 + Math.round((hS - ih * s) / 2);
      PX.icon(c, st[0], x, iy, s, st[0] === 'flame' ? .55 + .45 * (G.lives / G.maxLives) : 1); if (st[0] === 'coin') { goldPos.x = x + iw * s / 2; goldPos.y = iy + ih * s / 2; }
      x += iw * s + 2 * s; text(st[1], x, y0 + Math.round((hS - LH) / 2), st[2]); x += Math.max(tw(st[1]), tw('000')) + 6 * s;
    }
    const g3 = 3 * s, dpr = R.dpr || 1, gearLeft = Wr - 54 * dpr, gearBottom = iT + 54 * dpr;
    const testStage = !!stageBattle()?.test;
    const wn = T(testStage ? 'testStageWave' : 'wave', { n: waveNumber() });
    const callable = canCallWaveEarly();
    let sub, frac = -1;
    if (G.phase === 'play') { if (!G.spawning && G.nextIn > 0) { sub = callable && (tch || over(U.waveRect ? U.waveRect.x : -1, U.waveRect ? U.waveRect.y : -1, U.waveRect ? U.waveRect.w : 0, U.waveRect ? U.waveRect.h : 0)) ? T(tch ? 'tapToCall' : 'callNow', { gold: Math.round(G.nextIn * 3) }) : T('nextWaveIn', { sec: Math.ceil(G.nextIn) }); frac = 1 - G.nextIn / 6.5; } else { const n = G.mons.length + G.queue.length; sub = T('onTheRoad', { n }); } }
    else sub = G.phase === 'defeat' ? T('fireDied') : G.phase === 'clear' ? T(testStage ? 'passHolds' : 'bossDefeated') : T('newPassAwaits');
    const [biw, bih] = PX.iconSize('banner'), bw = biw * s, hW = LH * 2 + pad * 2 + s;
    const wW = Math.min(Wr - iL - 10 * s, Math.max(bw + 3 * s + tw(wn), tw(sub),
      tw(T('nextWaveIn', { sec: 0 })), tw(T('tapToCall', { gold: '00' }))) + pad * 2 + 4 * s);
    const middle = (iL + Wr) / 2, xw = Math.round(middle - wW / 2);
    let leftBottom = y0 + hS, leftWidth = wS;
    if (U.showFps) {
      const fps = R.fps ?? 60, small = Math.max(1, s - 1), line = PX.LINE * small + s;
      const unit = U.menu?.tower || U.inspected || selectedHero();
      const p = unit || (G.B && U.inside && !tch && groundAtScreen(U.mx, U.my));
      const coords = p ? `X ${p.x.toFixed(2)}  Z ${p.z.toFixed(2)}` : 'X --  Z --';
      PX.text(c, `${fps} FPS`, x0, leftBottom + 2*s, small, fps >= 34 ? COLR.ok : COLR.red, { outline: COLR.dark });
      PX.text(c, coords, x0, leftBottom + 2*s + line, small, unit ? COLR.amber : COLR.cold, { outline: COLR.dark });
      leftBottom += 2*s + 2*line;
      leftWidth = Math.max(wS, PX.measure('X -000.00  Z -000.00') * small);
    }
    const yw = xw >= x0 + leftWidth + g3 && xw + wW + g3 <= gearLeft ? y0 : Math.max(leftBottom, gearBottom) + g3;
    R.hudTop = Math.max(leftBottom, yw + hW, gearBottom);
    U.hud.length = 0;
    const hotW = callable && over(xw, yw, wW, hW);
    U.waveRect = { id: 'wave', x: xw, y: yw, w: wW, h: hW, fn: callWave, hud: true };
    if (callable) U.hud.push(U.waveRect);
    plate(xw, yw, wW, hW, hotW ? { bd: COLR.bdHi, bg: COLR.bg2 } : callable && tch ? { bd: '#8a6a3a' } : {});
    const tx0 = Math.round(middle - (bw + 3 * s + tw(wn)) / 2);
    c.save(); c.beginPath(); c.rect(xw + s, yw, wW - 2 * s, hW); c.clip();
    PX.icon(c, 'banner', tx0, yw + pad + Math.round((LH - bih * s) / 2), s);
    text(wn, tx0 + bw + 3 * s, yw + pad, COLR.amber);
    text(sub, middle, yw + pad + LH + s, callable && (tch || hotW) ? COLR.tx : COLR.dim, { align: 'c' });
    c.restore();
    if (frac >= 0) { c.fillStyle = '#2a2620'; c.fillRect(xw + 3 * s, yw + hW - 3 * s, wW - 6 * s, s); c.fillStyle = COLR.amber; c.fillRect(xw + 3 * s, yw + hW - 3 * s, Math.round((wW - 6 * s) * sat(frac)), s); }
    const hB = LH + pad * 2, zb = tch ? Math.max(22 * s, Math.round(44 * dpr)) : hB;
    const yB = Hb - zb - 5 * s;
    let tipB = null;
    const sq = (id, x, w, fn, tip, icon, on, row = yB) => {
      const r = { id, x, y: row, w, h: zb, fn, hud: true };
      const hot = over(x, row, w, zb), down = U.press === id, dy = down ? s : 0;
      U.hud.push(r);
      if (hot && tip) tipB = { x: x + w / 2, tip };
      plate(x, row + dy, w, zb, hot || down ? { bd: COLR.bdHi, bg: COLR.bg2 } : on ? { bd: '#8a6a3a' } : {});
      icon(x, row + dy);
    };
    const signIcon = (plus, col) => (x, y) => {
      const arm = Math.max(2 * s, Math.round(zb * .21)) * 2, th = Math.max(1, Math.round(zb / 16));
      const cx = Math.round(x + zb / 2), cy = Math.round(y + zb / 2);
      c.fillStyle = col;
      c.fillRect(cx - arm / 2, cy - th / 2, arm, th);
      if (plus) c.fillRect(cx - th / 2, cy - arm / 2, th, arm);
    };
    const label = (t, col) => (x, y) => { const k = Math.max(s, Math.floor(zb / 15)); PX.text(c, t, x + zb / 2, y + Math.round((zb - PX.LINE * k) / 2), k, col, { align: 'c' }); };
    const pauseIcon = (x, y) => {
      const u = zb / 18;
      c.fillStyle = COLR.tx;
      if (G.paused) {
        for (let i = 0; i < 4; i++) {
          c.fillRect(Math.round(x + (6.5 + i * 1.5) * u), Math.round(y + (5 + i) * u),
            Math.ceil(1.5 * u), Math.round((8 - 2 * i) * u));
        }
      } else {
        const top = Math.round(y + 5 * u), width = Math.round(2.2 * u), height = Math.round(8 * u);
        c.fillRect(Math.round(x + 6 * u), top, width, height);
        c.fillRect(Math.round(x + 9.8 * u), top, width, height);
      }
    };
    const xl = 5 * s + iL, speedX = xl + zb + g3;
    sq('pause', xl, zb, togglePause, G.paused ? T('resumeTip') : T('pauseTip'), pauseIcon, G.paused);
    sq('speed', speedX, zb, cycleSpeed, T('speedTip'), label(G.speed + '×', G.speed > 1 ? COLR.amber : COLR.tx), G.speed > 1);
    const manual = U.playerActive(), cmd = T(manual ? 'manualBuild' : 'autoBuild');
    const cmdX = speedX + zb + g3, cmdW = Math.min(tw(cmd) + pad * 2, Math.max(zb, (Wr - iL) * .45));
    sq('cmd', cmdX, cmdW, toggleCommand, T('settingsCommandHelp'), (x, y) => {
      const scale = Math.min(s, Math.max(1, Math.floor((cmdW - 2 * s) / PX.measure(cmd))));
      PX.text(c, cmd, x + cmdW / 2, y + Math.round((zb - PX.LINE * scale) / 2), scale, COLR.tx, { align: 'c' });
    }, !manual);
    let xr = Wr - 5 * s, yUp = yB - g3;
    if (tch) {
      const cur = camZoomNow(), zin = xr - zb, zout = zin - zb - g3;
      const zoomRow = cmdX + cmdW + g3 <= zout ? yB : yUp - zb;
      sq('zin', zin, zb, () => camZoomBy(1.5), T('zoomInTip'), signIcon(true, cur < 2.99 ? COLR.tx : '#5a5448'), false, zoomRow);
      sq('zout', zout, zb, () => camZoomBy(1 / 1.5), T('zoomOutTip'), signIcon(false, cur > camZoomMin() + .01 ? COLR.tx : '#5a5448'), false, zoomRow);
      if (zoomRow === yB) xr = zout;
      else yUp = zoomRow - g3;
    }
    if (CAM.man && (G.phase === 'play' || G.phase === 'defeat')) {
      const lbl = T('followFight'), w = tw(lbl) + pad * 2;
      const fits = xr - g3 - w >= cmdX + cmdW + g3;
      const x = fits ? xr - g3 - w : Wr - w - 5 * s;
      const y = fits ? yB + Math.round((zb - hB) / 2) : yUp - hB;
      const hot = over(x, y, w, hB);
      plate(x, y, w, hB, hot ? { bd: COLR.bdHi, bg: COLR.bg2 } : { bd: '#8a6a3a' });
      text(lbl, x + pad, y + Math.round((hB - LH) / 2), COLR.tx);
      U.hud.push({ id: 'follow', x, y, w, h: hB, fn: () => { camReset(); sfx('uiClick', CAM.x, CAM.z, .6); }, hud: true });
      if (!fits) yUp = y - g3;
    }
    const hero = liveHero();
    U.inspectRect = null;
    const towerBottom = yUp;
    if (U.menu?.tower) {
      portrait.select(null);
      yUp -= 3*LH + (18 + (tch ? 24 : 15))*s + g3;
    } else if (U.inspected) {
      portrait.select(null);
      yUp = drawInspection(U.inspected, iL, Wr, yUp) - g3;
    } else if (hero) {
      const name = I18N.lang === 'zh' || I18N.lang === 'zh-TW' ? hero.def.name : hero.def.enName;
      const p=G.party, level='Lv.'+(p?.level ?? 1);
      const hp=hpLabel(hero);
      const xp=`XP ${p?.xp ?? 0}/${p?.nextXp ?? partyLevelCost(1)}`;
      const [pw, ph] = PX.iconSize(hero.def.id), k = Math.max(2, s), bodyW = Math.max(tw(name),tw(level));
      const side = HERO_PORTRAITS[hero.def.id] ? Math.round(Math.min(28*s,68*dpr)) : 0;
      const portraitW = side || pw*k, portraitH = side || ph*k;
      const headerH=Math.max(portraitH,LH*2+s), barH=LH+2*s;
      const w=Math.min(Wr-iL-8*s,Math.max(portraitW+bodyW+pad*3,Math.max(tw(hp),tw(xp))+pad*4));
      const h=headerH+2*barH+3*pad+s;
      const x = Math.round((iL + Wr - w) / 2), y = yUp - h;
      plate(x, y, w, h, { bd: COLR.bdHi, bg: COLR.bg2 });
      if (side) {
        const left = (x+pad)/dpr, top = (y+pad)/dpr, size = side/dpr;
        if (left !== portraitX || top !== portraitY || size !== portraitSize) {
          const style = portrait.image.style;
          style.left = left+'px'; style.top = top+'px'; style.width = size+'px';
          portraitX = left; portraitY = top; portraitSize = size;
        }
      }
      if (portrait.select(hero.def.id)) {
        c.clearRect(x+pad,y+pad,side,side); // Image is behind HUD text, tooltips and hit targets.
      } else PX.icon(c, hero.def.id, x+pad+Math.floor((portraitW-pw*k)/2), y+pad+Math.floor((portraitH-ph*k)/2), k);
      const tx = x + pad * 2 + portraitW, bw = Math.max(0, x + w - pad - tx);
      c.save(); c.beginPath(); c.rect(tx,y,bw,headerH+pad); c.clip();
      text(name,tx,y+pad,COLR.amber); text(level,tx,y+pad+LH+s,COLR.tx);
      c.restore();
      const bar=(by,fraction,label,color)=>{
        const bx=x+pad,width=w-2*pad;
        c.fillStyle=COLR.dark; c.fillRect(bx,by,width,barH);
        c.fillStyle=color; c.fillRect(bx,by,Math.round(width*sat(fraction)),barH);
        text(label,x+w/2,by+s,'#fff',{align:'c'});
      };
      const barsY=y+headerH+pad*2;
      bar(barsY,hero.hp/hero.maxHp,hp,'#963f42');
      bar(barsY+barH+s,p ? p.xp/p.nextXp : 0,xp,'#37668c');
      U.heroRect = { x, y, w, h }; yUp = y - g3;
      const ability=hero===selectedHero() && hero.def.ability;
      if(ability){
        const {cd,count,cap}=ability.status(), ready=!cd && (cap==null || count<cap) && !G.paused;
        const title=`${tch?'':'[R] '}${T(ability.label)}${cap==null?'':`  ${count}/${cap}`}${cd?'  '+cd+'s':''}`;
        const width=Math.min(Wr-iL-8*s,tw(title)+pad*2), bx=Math.round((iL+Wr-width)/2), by=yUp-zb;
        sq('hero-ability',bx,width,activateSelectedAbility,null,(lx,ly)=>text(title,lx+width/2,ly+(zb-LH)/2,ready?COLR.ok:COLR.dim,{align:'c'}),ready,by);
        yUp=by-g3;
      }
      if (U.heroDeny > 0) {
        const caption = T('heroMoveBlocked'), dw = tw(caption) + pad * 2, dh = LH + pad * 2;
        const dx = Math.round((iL + Wr - dw) / 2), dy = yUp - dh;
        plate(dx, dy, dw, dh, { bd: COLR.red }); text(caption, dx + pad, dy + pad, COLR.tx); yUp = dy - g3;
      }
    } else portrait.select(null);
    const wrap = (str, maxW) => {
      const out = []; let cur2 = '';
      const tokens = str.includes(' ') ? str.split(' ').map((w, i) => (i ? ' ' + w : w)) : Array.from(str);
      for (const tk of tokens) {
        const t = cur2 + tk;
        if (cur2 && tw(t) > maxW) { out.push(cur2); cur2 = tk.trimStart(); }
        else cur2 = t;
      }
      if (cur2) out.push(cur2);
      return out;
    };
    const boxW = Wr - iL - 10 * s;
    if (G.paused && !settingsOpen) { const k = s + 1, t1 = T('paused'), w = PX.measure(t1) * k + pad * 4, h = PX.LINE * k + pad * 2; plate(Math.round(W / 2 - w / 2), yUp - h, w, h, { bd: COLR.bdHi }); PX.text(c, t1, W / 2, yUp - h + pad, k, COLR.amber, { align: 'c' }); yUp -= h + g3; }
    if (U.tip && !U.menu) {
      const d = MON[U.tip.type], md = I18N.mon(U.tip.type), a = sat(Math.min(U.tip.t * 4, (5.2 - U.tip.t) * 2)), head = T(d.boss ? 'bossPrefix' : 'newPrefix', { name: md.name }), lines = wrap(md.tip, Math.min(boxW - pad * 2, 46 * 6 * s));
      let w = tw(head); for (const l of lines) w = Math.max(w, tw(l)); w += pad * 2; const h = LH * (lines.length + 1) + pad * 2, x = Math.round((iL + Wr - w) / 2), y = yUp - h;
      c.globalAlpha = a; plate(x, y, w, h, { bd: d.boss ? COLR.ember : '#8a6a3a' }); text(head, x + w / 2, y + pad, COLR.amber, { align: 'c' }); lines.forEach((l, k) => text(l, x + w / 2, y + pad + (k + 1) * LH, COLR.tx, { align: 'c' })); c.globalAlpha = 1; yUp = y - g3;
    }
    if (tipB && !tch) {
      const w = tw(tipB.tip) + pad * 2, x = clamp(Math.round(tipB.x - w / 2), 4 * s + iL, Wr - w - 4 * s);
      plate(x, yB - g3 - hB, w, hB, { bd: COLR.bdHi });
      text(tipB.tip, x + pad, yB - g3 - hB + Math.round((hB - LH) / 2), COLR.tx);
    }
    for (let i = U.coins.length - 1; i >= 0; i--) {
      const q = U.coins[i]; q.t += R.frameDt; const u = sat(q.t / q.T), e = u * u * (3 - 2 * u), a = 1 - e;
      const px = a * a * q.sx + 2 * a * e * q.cx + e * e * goldPos.x, py = a * a * q.sy + 2 * a * e * q.cy + e * e * goldPos.y;
      PX.icon(c, 'coin', Math.round(px - 4 * s * .75), Math.round(py - 4 * s * .75), Math.max(2, s - 1), 1);
      if (u >= 1) { U.goldShown = Math.min(G.gold, U.goldShown + q.value); U.goldBump = 1; sfx('coin', CAM.x, CAM.z, .35, rnd()); U.coins.splice(i, 1); }
    }
    if (U.msg) {
      const m = U.msg; m.t += R.frameDt; const a = sat(Math.min(m.t * 3, (m.dur - m.t) * 2));
      if (m.t >= m.dur) U.msg = null; else { let sc = s + (m.big ? 2 : 1); while (sc > 2 && PX.measure(m.text) * sc + pad * 4 > Wr - iL - 6 * s) sc--; const w = PX.measure(m.text) * sc + pad * 4, h = PX.LINE * sc + pad * 2; c.globalAlpha = a; const yb = Math.max(Math.round(H * .2), R.hudTop + 4 * s); plate(Math.round(W / 2 - w / 2), yb, w, h, { bd: m.big ? COLR.ember : COLR.bdHi }); PX.text(c, m.text, W / 2, yb + pad, sc, m.big ? '#ffd9a8' : COLR.tx, { align: 'c' }); c.globalAlpha = 1; }
    }
    U.menuRect = null;
    if (U.menu && G.phase === 'play') {
      const m = U.menu, p = proj(m.pad.x, m.pad.y + (m.tower ? Math.min(3.6, m.tower.mounts.top) : 1.2), m.pad.z), a = sat(m.t * 8), mp = 6 * s;
      const button = (bx, by, bw2, bh2, id, enabled, fn, kind, on) => {
        const ov = over(bx, by, bw2, bh2) && !U.gp.active, focused = U.gp.active && U.btns.length === m.focus;
        const b = { id, fn, kind, x: bx, y: by, w: bw2, h: bh2 }; U.btns.push(b); if (ov) hot = b; const down = U.press === id, lit = ov || focused || on || down;
        plate(bx, by + (down ? s : 0), bw2, bh2, { bg: lit ? COLR.bg2 : 'rgba(16,18,27,0.96)', bd: lit ? COLR.bdHi : (enabled ? COLR.bd : '#3a342c'), hi: lit ? 'rgba(232,176,74,0.18)' : null });
        return { lit, dy: down ? s : 0 };
      };
      const place = (wP, hP) => { const below = p.y - hP - 7 * s < R.hudTop + 2 * s && p.y + 26 * s + hP < Hb - 4 * s; return [clamp(Math.round(p.x - wP / 2), 4 * s + iL, Wr - wP - 4 * s), below ? Math.round(p.y + 26 * s) : clamp(Math.round(p.y - hP - 7 * s), Math.min(R.hudTop + 4 * s, Hb - hP - 4 * s), Hb - hP - 4 * s)]; };
      c.globalAlpha = a;
      if (!m.tower) {
        const nT = Math.max(1, TOWER_KINDS.length), bwid = 31 * s, bh = 35 * s, gapb = 3 * s, rowW = nT * bwid + (nT - 1) * gapb;
        let lit = null; const fk = U.gp.active ? TOWER_KINDS[m.focus % nT] : null;
        const lines = k => { if (!k) return tch ? [T('chooseTower'), T('tapOneSee'), T('tapAgainBuild')] : [T('chooseTower'), T('hoverOrPress'), T('toSeeWhat')]; const td = I18N.tower(k); return [td.name].concat(td.desc); };
        let textW = tw(T('tapConfirmBuild')); for (const k of [null].concat(TOWER_KINDS)) for (const l of lines(k)) textW = Math.max(textW, tw(l));
        const wP = Math.max(rowW, textW) + mp * 2, hP = mp * 2 + LH + 3 * s + bh + 4 * s + LH * 3 + 2 * s + (tch ? LH + s : 0), [px, py] = place(wP, hP);
        U.menuRect = { x: px, y: py, w: wP, h: hP };
        plate(px, py, wP, hP); text(T('buildHere'), px + mp, py + mp, COLR.amber);
        const bx0 = px + Math.round((wP - rowW) / 2), by = py + mp + LH + 3 * s;
        TOWER_KINDS.forEach((kind, i) => {
          const d = TOWER[kind], can = G.gold >= d.cost[0], bx = bx0 + i * (bwid + gapb);
          const r = button(bx, by, bwid, bh, 'b' + kind, can, () => { if (U.touch && m.sel !== kind) { m.sel = kind; sfx('uiHover', m.pad.x, m.pad.z, .8); } else doBuild(m.pad, kind); }, kind, m.sel === kind);
          const [iw, ih] = PX.iconSize(d.icon); PX.icon(c, d.icon, bx + Math.round((bwid - iw * s) / 2), by + 6 * s + r.dy, s, can ? 1 : .45);
          if (!tch) text('' + (i + 1), bx + 3 * s, by + 2 * s + r.dy, COLR.dim);
          const cw2 = 8 * s + 2 * s + tw('' + d.cost[0]), cx0 = bx + Math.round((bwid - cw2) / 2), cyCost = by + bh - LH - 3 * s + r.dy;
          PX.icon(c, 'coin', cx0, cyCost + Math.round((LH - 8 * s) / 2), s, can ? 1 : .5); text('' + d.cost[0], cx0 + 10 * s, cyCost, can ? COLR.amber : COLR.red);
          if (r.lit) lit = kind;
        });
        const ls = lines(lit || fk), ty = by + bh + 4 * s;
        text(ls[0], px + mp, ty, lit || fk ? COLR.tx : COLR.dim); text(ls[1], px + mp, ty + LH + s, COLR.dim); if (ls[2]) text(ls[2], px + mp, ty + LH * 2 + s, COLR.dim);
        if (tch && m.sel) { const can = G.gold >= TOWER[m.sel].cost[0]; text(can ? T('tapConfirmBuild') : T('notEnoughGold'), px + mp, ty + LH * 3 + 2 * s, can ? COLR.amber : COLR.red); }
      } else {
        const t = m.tower, d = t.def, td = I18N.tower(t.kind), maxed = t.lvl >= 2, upc = maxed ? 0 : d.cost[t.lvl + 1], can = !maxed && G.gold >= upc && t.state === 'active', refund = Math.round(t.spent * .6), L1 = t.lvl + 1;
        const ul = maxed ? T('maxLevel') : T('upgradeCost', { cost: upc }), sl = m.sellArm ? T('confirmSell', { gold: refund }) : T('sellRefund', { gold: refund }), iw9 = 9 * s, bw3 = Math.max(tw(ul), tw(sl), tw(T('confirmSell', { gold: refund }))) + iw9 + 11 * s, bh = (tch ? 24 : 15) * s, by0 = Math.round((bh - LH) / 2), iy0 = Math.round((bh - 9 * s) / 2);
        const st = d.isGuard ? T('guardStat', { n: d.n[t.lvl], hp: d.garrisonStats[t.lvl].maxHp }) : T('towerStat', { range: d.range[t.lvl].toFixed(1), dmg: d.levelStats[t.lvl].attackPower });
        const nx = maxed ? T('killsStat', { kills: t.kills }) : (d.isGuard ? T('nextGuardStat', { n: d.n[L1], hp: d.garrisonStats[L1].maxHp }) : T('nextTowerStat', { range: d.range[L1].toFixed(1), dmg: d.levelStats[L1].attackPower }));
        const title = td.name + '  Lv.' + L1;
        const wP = Math.min(Wr-iL-8*s, Math.max(bw3 * 2 + 3 * s, tw(title) + 26 * s, tw(st), tw(nx)) + mp * 2);
        const hP = mp * 2 + LH * 3 + 6 * s + bh, px = Math.round((iL+Wr-wP)/2), py = towerBottom-hP;
        U.menuRect = { x: px, y: py, w: wP, h: hP };
        plate(px, py, wP, hP, {bd:COLR.amber,bg:COLR.bg2}); text(title, px + mp, py + mp, COLR.amber);
        for (let i = 0; i < 3; i++) PX.icon(c, i <= t.lvl ? 'star' : 'starEmpty', px + wP - mp - (3 - i) * 6 * s, py + mp + Math.round((LH - 5 * s) / 2), s);
        text(st, px + mp, py + mp + LH + s, COLR.tx); text(nx, px + mp, py + mp + LH * 2 + 2 * s, maxed ? COLR.dim : COLR.ok);
        const by = py + mp + LH * 3 + 6 * s, bwf = Math.floor((wP - mp * 2 - 3 * s) / 2);
        let r = button(px + mp, by, bwf, bh, 'up', can, () => doUpgrade(t), null, false);
        PX.icon(c, 'upgrade', px + mp + 4 * s, by + iy0 + r.dy, s, can ? 1 : .4); text(ul, px + mp + 4 * s + iw9 + 3 * s, by + by0 + r.dy, can ? COLR.tx : (maxed ? COLR.dim : COLR.red));
        r = button(px + mp + bwf + 3 * s, by, bwf, bh, 'sell', true, () => { if (!m.sellArm) { m.sellArm = true; sfx('uiHover', t.x, t.z, .8); } else { buzz(16); doSell(t); } }, null, m.sellArm);
        PX.icon(c, 'sell', px + mp + bwf + 7 * s, by + iy0 + r.dy, s); text(sl, px + mp + bwf + 7 * s + iw9 + 3 * s, by + by0 + r.dy, m.sellArm ? COLR.ember : COLR.tx);
      }
      c.globalAlpha = 1;
    }
    if (hot !== U.hotBtn && hot) sfx('uiHover', CAM.x, CAM.z, .5);
    U.hotBtn = hot;
    if (U.armed && mouse && G.phase === 'play') { const l = T('armedTip', { name: I18N.tower(U.armed).name }), w = tw(l) + pad * 2, hA = LH + pad * 2; const xx = clamp(U.mx + 10 * s, 2 * s, W - w - 2 * s), yy = clamp(U.my + 10 * s, 2 * s, H - hA - 2 * s); plate(xx, yy, w, hA, { bd: COLR.bdHi }); text(l, xx + pad, yy + pad, COLR.tx); }
    if (U.titleT < 7 && !U.menu && !hero && !U.inspected) {
      const a = sat(Math.min((U.titleT - .4) * 1.5, (6.6 - U.titleT) * 1.2));
      if (a > 0) {
        const bName = I18N.biome(G.B.bio), sc = s * 2, t1 = T('gameTitle'), t2 = [bName]; if (G.best > 5) t2.push(T('bestRun', { n: G.best }));
        let w = PX.measure(t1) * sc; for (const l of t2) w = Math.max(w, tw(l)); w += pad * 4; const h = PX.LINE * sc + LH * t2.length + pad * 2 + 2 * s, yy = Hb - h - 12 * s - zb;
        c.globalAlpha = a; plate(Math.round(W / 2 - w / 2), yy, w, h); PX.text(c, t1, W / 2, yy + pad, sc, '#ffd9a8', { align: 'c' }); t2.forEach((l, k) => text(l, W / 2, yy + pad + PX.LINE * sc + s + k * LH, k === 0 && t2.length > 1 ? COLR.tx : COLR.dim, { align: 'c' })); c.globalAlpha = 1;
      }
    }
    if (typeof DIRECTOR !== 'undefined' && DIRECTOR.dialog && !U.menu) {
      const dg = DIRECTOR.dialog, a = sat(Math.min(dg.t * 4, (dg.dur - dg.t) * 2.5));
      const lines = wrap(dg.text, Math.min(boxW - pad * 3, 52 * 6 * s));
      let w = dg.speaker ? tw(dg.speaker) + 8 * s : 0;
      for (const l of lines) w = Math.max(w, tw(l));
      w += pad * 3;
      const h = LH * (lines.length + (dg.speaker ? 1 : 0)) + pad * 2 + (dg.speaker ? 2 * s : 0);
      const dx0 = Math.round((iL + Wr - w) / 2), dy0 = yUp - h;
      c.globalAlpha = a;
      plate(dx0, dy0, w, h, { bd: COLR.bdHi, bg: COLR.bg2 });
      let ty2 = dy0 + pad;
      if (dg.speaker) { text(dg.speaker, dx0 + pad * 1.5, ty2, COLR.amber); ty2 += LH + 2 * s; }
      lines.forEach((l, k) => text(l, dx0 + pad * 1.5, ty2 + k * LH, COLR.tx));
      c.globalAlpha = 1;
    }
  }
  U.init = initUI; U.update = update; U.draw = draw; U.audioGesture = audioGesture;
  return U;
})();
