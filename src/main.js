
// ============================================================================
// main.js — 相机系统（含不规则边界 SDF 软限制）、主循环调度与启动入口 (boot)
//
// 【核心流程】
// - applyCamera / updateCamera : 正交微缩相机平滑追踪战场重心，亚像素对齐防抖动，并沿 playablePolygon 距离场软阻尼限位；
// - step(rdt)                  : 推进波次、AI、防御塔、怪物寻路碰撞、弹道、视锥裁剪角色绘制、粒子与动态光源池分配；
// - frame(now)                 : 驱动逻辑步进、3D 渲染管线、2D HUD 绘制及自适应分辨率调节；
// - boot()                     : 按序初始化渲染器 -> 材质 -> 灯光 -> 特效 -> 骨骼库 (initKits) -> 首关战场 -> 暴露 window.__cw。
// ============================================================================

function applyCamera() { projectBoardCamera(G.B); UI.updateHover(); }
function updateCamera(dt, hudDt = dt) {
  const B = G.B, curBH = B && B.bh ? B.bh : 18; let wx = 0, wz = 0, ws = 7, boss = false;
  if (G.phase === 'play' || G.phase === 'defeat') {
    for (const m of G.mons) {
      if (m.dead || (!m.vis && !m.fly)) continue;
      let w = 1 + 2.5 * m.prog; if (m.foe) w *= 2.4; if (m.flash > 0) w *= 1.5; if (m.def.boss) { w *= 16; boss = true; }
      wx += m.x * w; wz += m.z * w; ws += w;
    }
    for (const t of G.towers) if (t.recent > 5) { const w = Math.min(4, t.recent / 20); wx += t.x * w; wz += t.z * w; ws += w; }
  }
  let tx = wx / ws, tz = wz / ws; const l = Math.hypot(tx, tz), lim = lerp(10.5, 6.5, smooth(.62, 1.15, CAM.aspect)) + Math.max(0, curBH - 18) * .72; if (l > lim) { tx *= lim / l; tz *= lim / l; }
  const away = G.phase === 'clear' || G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn';
  if (away) { tx = 0; tz = 0; }
  CAM.fx = damp(CAM.fx, tx, .9, dt); CAM.fz = damp(CAM.fz, tz, .9, dt);
  CAM.sx = damp(CAM.sx, CAM.fx, .8, dt); CAM.sz = damp(CAM.sz, CAM.fz, .8, dt);
  if (away) { CAM.man = false; CAM.za = null; }
  if (CAM.za) { const a = CAM.za, z0 = CAM.man ? CAM.mzoom : CAM.zoom, r = a.to / z0; camZoomAt(Math.pow(r, 1 - Math.exp(-dt * (a.rate || 9))), a.px, a.py); if (Math.abs(Math.log(a.to / CAM.mzoom)) < .012 || Math.abs(CAM.mzoom - z0) < 1e-5) CAM.za = null; }
  if (typeof DIRECTOR !== 'undefined' && DIRECTOR.cam) {
    const dc = DIRECTOR.cam;
    CAM.fx = damp(CAM.fx, dc.x, 3.2, dt); CAM.fz = damp(CAM.fz, dc.z, 3.2, dt);
    CAM.sx = damp(CAM.sx, CAM.fx, 3.2, dt); CAM.sz = damp(CAM.sz, dc.z, 3.2, dt);
    CAM.x = CAM.sx; CAM.z = CAM.sz;
    CAM.zoom = damp(CAM.zoom, dc.zoom || 1.25, 2.5, dt);
  } else if (CAM.man) { CAM.x = CAM.sx = CAM.mx; CAM.z = CAM.sz = CAM.mz; CAM.zoom = CAM.mzoom; }
  else {
    CAM.x = CAM.sx; CAM.z = CAM.sz;
    CAM.yaw = angDamp(CAM.yaw, PI / 4, 2.5, dt);
    CAM.elev = damp(CAM.elev, 38 * PI / 180, 2.5, dt);
    const baseZoom = curBH > 18 ? clamp(18 / curBH * 1.18, .68, 1) : 1;
    const zt = away ? .78 * baseZoom : (G.phase === 'defeat' ? .92 * baseZoom : (boss ? 1.14 * baseZoom : baseZoom));
    CAM.zoom = damp(CAM.zoom, zt, zt < CAM.zoom ? 1.1 : .7, dt);
  }
  CAM.y = damp(CAM.y, .4, 1, dt);
  if (hudDt) UI.updateCameraKeys(hudDt);
  const lk = window.__cw && window.__cw.lock; if (lk) { CAM.x = lk[0]; CAM.z = lk[1]; CAM.zoom = lk[2] || 1; }
}

function camGrab() { if (!CAM.man) { CAM.man = true; CAM.mx = CAM.x; CAM.mz = CAM.z; CAM.mzoom = CAM.zoom; } }
function camZoomMin() {
  const bh = G.B && G.B.bh ? G.B.bh : 18, span = bh * 2 + 10;
  return clamp(Math.max(CAM.base * CAM.aspect / (span * 1.28), CAM.base / (span * 1.05)), .38, 1);
}
function clampCamPos(x, z, zoom) {
  const B = G.B, wbh = B && B.wbh ? B.wbh : 34, vh = CAM.base / (zoom || 1), vw = vh * CAM.aspect;
  const lim = Math.max(5, wbh - Math.max(vw * .34, vh * .38));
  x = clamp(x, -lim, lim);
  z = clamp(z, -lim, lim);
  if (B && B.playSdfAt) {
    const maxSdf = 4.2;
    for (let it = 0; it < 4; it++) {
      const s = B.playSdfAt(x, z);
      if (s <= maxSdf) break;
      const gx = B.playSdfAt(x + .8, z) - B.playSdfAt(x - .8, z);
      const gz = B.playSdfAt(x, z + .8) - B.playSdfAt(x, z - .8);
      const gl = Math.hypot(gx, gz);
      if (gl > 1e-4) {
        x -= gx / gl * (s - maxSdf);
        z -= gz / gl * (s - maxSdf);
      } else {
        const rl = Math.hypot(x, z) || 1;
        x -= x / rl * (s - maxSdf);
        z -= z / rl * (s - maxSdf);
      }
      x = clamp(x, -lim, lim);
      z = clamp(z, -lim, lim);
    }
  }
  CAM.mx = x;
  CAM.mz = z;
}
function camPan(dx, dy) {
  if (G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn' || G.phase === 'clear') return;
  camGrab(); const upp = CAM.base * CAM.aspect / CAM.mzoom / R.dw, se = Math.sin(CAM.elev), sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw), du = dx * upp, dv = -dy * upp;
  clampCamPos(CAM.mx - cy * du + sy * dv / se, CAM.mz + sy * du + cy * dv / se, CAM.mzoom);
}
function camOrbit(dyaw, delev) {
  if (G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn' || G.phase === 'clear') return;
  camGrab();
  CAM.yaw = ((CAM.yaw + dyaw) % TAU + TAU) % TAU;
  CAM.elev = clamp(CAM.elev + delev, 18 * PI / 180, 75 * PI / 180);
}
function camZoomAt(f, px, py) {
  if (G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn' || G.phase === 'clear') return;
  camGrab(); const z0 = CAM.mzoom, z1 = clamp(z0 * f, camZoomMin(), 3), k = 1 - z0 / z1, upp = CAM.base * CAM.aspect / z0 / R.dw;
  const a = (px - R.dw / 2) * upp * k, b = -(py - R.dh / 2) * upp * k / Math.sin(CAM.elev), sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  CAM.mzoom = z1;
  clampCamPos(CAM.mx + cy * a - sy * b, CAM.mz - sy * a - cy * b, z1);
}
function camReset() { CAM.man = false; CAM.za = null; }
function camZoomTo(z, px, py, rate) { CAM.za = { to: clamp(z, camZoomMin(), 3), px: px === undefined ? R.dw / 2 : px, py: py === undefined ? R.dh / 2 : py, rate }; }
function camZoomNow() { return CAM.za ? CAM.za.to : CAM.man ? CAM.mzoom : CAM.zoom; }
function camZoomBy(f) { camZoomTo(camZoomNow() * f); }

const _sfxLast = {};
const _GLOBAL_SFX = { horn: 1, hornBoss: 1, roar: 1, bossDie: 1, bossStep: 1, beaconOut: 1, crumble: 1, rise: 1, leak: 1 };
function sfx(name, x, z, gain = 1, p = 0) {
  if (!AU.ready) return;
  const isGlobal = _GLOBAL_SFX[name] || name.startsWith('ui');
  if (!isGlobal) {
    if (!inView(x, CAM.y, z, 10.0)) return;
    const now = performance.now();
    if (now - (_sfxLast[name] || 0) < 28) return;
    _sfxLast[name] = now;
  }
  const dx = x - CAM.x, dz = z - CAM.z, u = dx * Math.cos(CAM.yaw) - dz * Math.sin(CAM.yaw);
  const att = isGlobal ? clamp(1.12 - Math.hypot(dx, dz) / 46, .4, 1) : clamp(1.15 - Math.hypot(dx, dz) / 38, .08, 1);
  AU.play(name, clamp(u / ((R.viewW || 40) * .5), -1, 1) * .75, gain * att * (.72 + .28 * CAM.zoom), p);
}

const _torch = [];
function step(rdt, hudDt = rdt, revealing = false, present = false) {
  G.slowmo = Math.max(0, G.slowmo - rdt);
  const dt = rdt * (G.slowmo > 0 ? lerp(1, .32, sat(G.slowmo / .35)) : 1);
  G.t += dt; SH.uTime.value = G.t;
  const B = G.B;
  updateViewBounds();
  beginParts(); G.hbars.length = 0;
  updateFX(dt, G.t);
  const live = G.phase === 'play' || G.phase === 'defeat' || G.phase === 'clear';
  if (live) {
    // Let deployed units march during the reveal without spending the player's opening countdown.
    if (!revealing) { updateWaves(dt); aiThink(dt); }
    rebuildMonGrid();
    if (!revealing) updateGateSupport(dt);
    for (const t of G.towers) if (t.alive) t.update(dt);
    updateHero(dt,!revealing);
    updateUnits(dt);
    for (let i = G.mons.length - 1; i >= 0; i--) if (G.mons[i].dead) swapRemove(G.mons, i);
    rebuildMonGrid();
    updateProjectiles(dt);
    if(G.party?.pending && !revealing) PARTY_PANEL.checkArrival();
  }
  // Only the last simulation step is presented. Pick against its camera and
  // updated positions before any selectable rig submits its instances.
  const projectEarly = present && G.phase === 'play';
  if (projectEarly) {
    updateCamera(dt, hudDt);
    projectBoardCamera(B);
    UI.updateHover(true);
  }
  // The old battlefield is still visible as the fog closes, but combat is frozen.
  const closing = G.phase === 'fogOut' && R.fogCover < FULL_FOG;
  let drawnMons = 0;
  if (live || closing) {
    if (closing) for (const t of G.towers) if (t.alive) t.def.onDraw?.(t);
    for (const m of G.mons) {
      if (inView(m.x, m.y + 1, m.z, 2.8 + m.rad)) { drawMonster(m, G.t, live); drawnMons++; }
      else if (m.torch && m.flame) { m.flame.x = m.x; m.flame.y = m.y + .9 * m.scale; m.flame.z = m.z; m.lx = m.x; m.ly = m.y + 1.1; m.lz = m.z; }
    }
    drawFormingRetinue(G.retinue);
    if (G.party) drawTownPosts();
    for (const f of G.men) if (!f.dead) {
      if(f.ownedRetinue) drawFormingRetinue(f.ownedRetinue);
      if (G.phase==='play') regenerateUnit(f,dt,G.t);
      if (inView(f.x, f.y + .8, f.z, 2.2)) {
        drawFootman(f, live);
        if (f.casting?.projectileEffect) drawProjectileCharge(f, live ? dt : 0);
        if (f.aura) drawAllyAura(f);
      }
      else if (f.torch && f.flame) { f.flame.x = f.x; f.flame.y = f.y + .9; f.flame.z = f.z; f.lx = f.x; f.ly = f.y + 1.1; f.lz = f.z; }
    }
    const hero = G.hero;
    if (G.phase==='play' && hero) regenerateUnit(hero,dt,G.t);
    if (hero && !hero.dead && inView(hero.x, hero.y + .85, hero.z, 2.5)) {
      drawFocusableModel(hero);
      if (hero.casting?.projectileEffect) drawProjectileCharge(hero, live ? dt : 0);
      if(hero.aura) drawAllyAura(hero);
      if (live) {
        pushHbar(hero.x, hero.y + 1.84 * hero.scale, hero.z, sat(hero.hp / hero.maxHp), false, true, null, true, hero.casting ? hero.castProgress : -1);
      }
    }
    if (G.phase === 'play') {
      const k0 = (G.gold >= 70 ? 1 : .5) * (UI.manual ? 1.25 : 1);
      drawPadMarkers(B, G.t, k0);
    }
  }
  if (G.fallen.length && (live || closing)) drawFallenAllies(live ? dt : 0);
  R.drawnMons = drawnMons;
  updateDebris(dt, FX.groundAt, d => { UI.coinFrom(d.p.x, d.p.y, d.p.z, d.value || 0); fxTimed(5, d.p.x, d.p.y, d.p.z, .5, .5, 2.4, 1.8, .6, .8, .12); });
  updatePhase(dt);
  if (!projectEarly) updateCamera(dt, revealing ? 0 : hudDt);
  updateLights(dt, G.t, CAM.x, CAM.z);
  _torch.length = 0;
  for (const m of G.mons) {
    if ((m.torch || m.glowL) && !m.dead && inView(m.lx, m.ly, m.lz, 9.0)) {
      if (m.vis || (m.route && m.route.cave && m.route.cave.kind === 'fog' && B.playSdfAt(m.x, m.z) < 9.5)) _torch.push(m);
    }
  }
  for (const f of G.men) if (f.torch && !f.dead && inView(f.lx, f.ly, f.lz, 9.0)) _torch.push(f);
  for (const a of G.arrows) if (a.lI && inView(a.lx, a.ly, a.lz, 9.0)) _torch.push(a);
  updateTorchLights(dt, _torch, CAM.x, CAM.z);
  collectMistLights();
  endParts(); endFX(dt);
  if (revealing) return;
  DIRECTOR.update(rdt);
  UI.update(rdt, hudDt);
  if (present && !projectEarly) applyCamera();
  if (AU.ready) { let lit = 0; for (const t of G.towers) if (t.alive && t.em.on > .5 && t.def.spot !== false) lit++; AU.setAmbience(sat((.3 + lit * .06) * LT.beaconOn + .05), sat((G.phase === 'play' ? .5 : .85) * B.bio.wind), G.bossAlive && G.phase === 'play' ? 1 : 0); AU.update(rdt); }
}

const battleQuality = createQualityGovernor();
let _last = 0, _acc = 0, _frames = 0, _fAcc = 0, _fCnt = 0;
// No per-frame log entries or allocations. Preserve real foreground intervals before dt clamping.
let battleFrameRequest = 0, framePart = 'simulation', maxFrameMs = 0, slowFrames = 0, firstBattleDraw = true;
CWDiag.bind(battleDiagnosticState, BATTLE_DIAG_SERIES);
function frame(now) {
  try { runFrame(now); }
  catch (error) {
    battleFrameRequest = 0;
    // Loss may invalidate a render before the browser delivers webglcontextlost.
    if (framePart === 'render' && R.renderer.getContext().isContextLost()) { CWDiag.mark('battle.render-interrupted'); return; }
    CWDiag.failure('frame.' + framePart, error, true); console.error('Battle stopped', error); return;
  }
  battleFrameRequest = requestAnimationFrame(frame);
}
function runFrame(now) {
  if (now - _last < FRAME_MIN_MS) return;
  const raw = (now - _last) / 1000, rdt = Math.min(.05, Math.max(.001, raw)); _last = now; R.frameDt = rdt;
  framePart = 'simulation';
  if (!document.hidden) { const ms = Math.round(raw * 1000); if (ms > maxFrameMs) maxFrameMs = ms; if (ms > 100) slowFrames++; }
  if (G.paused) {
    if (!BATTLE_SETTINGS.active && !PARTY_PANEL.active) { updateCamera(rdt); UI.update(rdt); }
    applyCamera();
  } else {
    const nSteps = (G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn') ? 1 : G.speed;
    for (let i = 0; i < nSteps && !G.paused; i++) step(rdt, rdt / nSteps, false, i === nSteps - 1);
  }
  R.fade = Math.min(1, R.fade + rdt * 1.6);
  framePart = 'render';
  if (firstBattleDraw) CWDiag.checkpoint('first-render.begin');
  renderFrame();
  if (!document.hidden && raw <= .25) {
    _fAcc += raw; _fCnt++;
    if (R.fps === undefined) { R.fps = Math.round(1 / raw); R.frameMs = +(raw * 1000).toFixed(1); }
    if (_fAcc >= .4) {
      const fms = _fAcc / _fCnt * 1000;
      R.fps = Math.round(1000 / fms);
      R.frameMs = +fms.toFixed(1);
      R.fpsDetail = R.iw + 'x' + R.ih + ' · dc ' + R.renderer.info.render.calls + ' · 单位 ' + (R.drawnMons || 0) + '/' + G.mons.length;
      _fAcc = 0; _fCnt = 0;
    }
  }
  framePart = 'hud'; UI.draw();
  if (firstBattleDraw) { firstBattleDraw = false; CWDiag.checkpoint('first-render.ok'); }
  if (document.hidden || raw > .25) { _acc = 0; _frames = 0; return; }
  _acc += raw; _frames++;
  if (_acc >= 2) {
    const ms = _acc / _frames * 1000;
    R.fpsText = (1000 / ms).toFixed(0) + ' fps  ' + R.iw + 'x' + R.ih + '  calls ' + R.renderer.info.render.calls + '  mons ' + (R.drawnMons || 0) + '/' + G.mons.length;
    battleQuality(ms, _acc);
    _acc = 0; _frames = 0;
  }
}

function showLoading(value, title) {
  document.getElementById('load').hidden = false;
  document.getElementById('load-title').textContent = T(title);
  const progress = document.getElementById('load-progress');
  progress.hidden = false;
  progress.value = value;
  document.getElementById('load-detail').hidden = true;
}

// Leave a paint between changing the loading screen and a synchronous build or draw.
function paintLoadingScreen() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

let menuShowcase = null;
let rendererReady = false;
function ensureGameRenderer() {
  if (rendererReady) return;
  if (matchMedia('(pointer: coarse)').matches && !HASH.noscale) R.quality = .85;
  initBoardRenderer();
  rendererReady = true;
}

async function prepareBattle(heroId) {
  G.heroId = heroId; CWDiag.checkpoint('prepare', heroId);
  const interactive = !!heroId;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) FX.shakeK = .25;
  ensureGameRenderer(); initKits();
  initPadMarker();
  G.boardSeed = HASH.seed ? +HASH.seed : 1 + Math.floor(Math.random() * 9000);
  G.boardIndex = +(HASH.board || 0); G.level = +(HASH.level || 0);
  { const bi = HASH.biome === undefined ? -1 : BIOMES.findIndex(b => b.key === HASH.biome || b.name.toLowerCase() === String(HASH.biome).toLowerCase()); BIOME.start = (bi >= 0 ? bi : HASH.biome !== undefined && isFinite(+HASH.biome) ? +HASH.biome : HASH.seed ? 0 : Math.floor(Math.random() * BIOMES.length)) - G.boardIndex; }
  const { map: initCustom, stage } = battlefieldForLevel(G.level);
  showLoading(1, 'loadTerrain');
  if (interactive) await paintLoadingScreen();
  const detail = document.getElementById('load-detail');
  noteBoardBuild(initCustom);
  const B = G.B = interactive || initCustom?.batchInitialBuild
    ? await buildBoardBatched(G.boardSeed++, G.boardIndex++, initCustom, (_, n) => {
      detail.textContent = T('loadBatch', { n });
      detail.hidden = false;
    })
    : buildBoard(G.boardSeed++, G.boardIndex++, initCustom);
  CWDiag.mark('board.ready');
  if (interactive) {
    showLoading(2, 'loadUnits');
    await paintLoadingScreen();
    if (R.cssW !== innerWidth || R.cssH !== innerHeight) resizeRenderer();
    R.canvas.inert = true;
  }
  UI.init();
  bindBattleStage(stage);
  R.scene.add(B.group); activateBoard(B, true);
  beginBattle(true);
}

function enableBattle() {
  R.canvas.inert = false;
  BATTLE_SETTINGS.showBattleButton();
  PARTY_PANEL.enable();
  window.addEventListener('resize', resizeRenderer);
  window.addEventListener('orientationchange', () => setTimeout(resizeRenderer, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeRenderer);
  const graphics = installBattleRecovery(R.canvas, {
    suspend() { cancelAnimationFrame(battleFrameRequest); battleFrameRequest = 0; },
    resume() {
      _last = performance.now(); _acc = _frames = _fAcc = _fCnt = 0;
      if (!HASH.manual) battleFrameRequest = requestAnimationFrame(frame);
    },
  });
  document.addEventListener('visibilitychange', () => { UI.dropTouches(); if (!document.hidden) { _last = performance.now(); UI.keepAwake(); } });
  window.addEventListener('blur', () => UI.dropTouches());
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => setTimeout(resizeRenderer, 60));
  window.__cw = { G, R, CAM, UI, LT, FX, AI, PX, MON, ROSTER, TOWER, TOWER_KINDS, BIOMES, CUSTOM_MAPS, TRAIT, DIRECTOR, CTX, I18N, registerMonster, registerTower, registerSoldier, registerMap, registerStage, step(dt, hudDt, revealing) { if (!graphics.blocked) step(dt, hudDt, revealing); }, setPhase, spawnMonster, hitMonster, hitAlly, heroFloor: groundFloor, planHeroPath: planGroundPath, camPan, camZoomAt, MAT, tick(dt, render) { if (graphics.blocked) return; R.frameDt = dt; step(dt, dt, false, true); R.fade = 1; if (render) renderFrame(); UI.draw(); }, bench(n = 40) { const gl = R.renderer.getContext(), px = new Uint8Array(4); applyCamera(); renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let i = 0; i < n; i++) { applyCamera(); renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t0) / n).toFixed(2); }, build(i, kind, lvl) { const pad = G.B.pads[i]; if (pad.tower) return; G.gold += 999; const t = buildTower(pad, kind, false); for (let k = 0; k < 90; k++) step(1 / 30); for (let l = 0; l < (lvl || 0); l++) { G.gold += 999; upgradeTower(t); for (let k = 0; k < 90; k++) step(1 / 30); } return t.kind + t.lvl; } };
  if (HASH.k) G.k = clamp(Math.trunc(+HASH.k) || 0, 0, stageWaveLimit() - 1);
  if (HASH.ff) { const n = Math.round(+HASH.ff * 30); for (let i = 0; i < n; i++) step(1 / 30); CAM.sx = CAM.fx; CAM.sz = CAM.fz; R.fade = 1; }
  if (HASH.phase) setPhase(HASH.phase);
  if (HASH.cam) { const c = HASH.cam.split(',').map(Number); window.__cw.lock = c; }
  document.getElementById('load').hidden = true;
  CWDiag.mark('battle.ready');
  window.dispatchEvent(new Event('cw-ready'));
  if (R.renderer.getContext().isContextLost()) graphics.lost(); // Loss during the menu/battle handoff.
  if (HASH.manual || graphics.blocked) return;
  _last = performance.now();
  battleFrameRequest = requestAnimationFrame(frame);
}
function showStartError(error, returnToMenu) {
  CWDiag.failure('battle.start', error, true);
  console.error('Stonebound could not start', error);
  document.getElementById('load').hidden = false;
  document.getElementById('load-progress').hidden = true;
  const title = document.getElementById('load-title');
  if (!R.renderer) title.innerHTML = T('webglError');
  else title.textContent = T('loadFailed');
  const detail = document.getElementById('load-detail');
  detail.hidden = !R.renderer;
  detail.textContent = error.message || String(error);
  if (returnToMenu) {
    const back = document.getElementById('load-back');
    back.hidden = false;
    back.textContent = T('menuBack');
    // Reload to release any partially initialized renderer and battle state.
    back.onclick = () => location.reload();
    back.focus();
  }
}

async function startDirect() {
  try { await prepareBattle(null); enableBattle(); }
  catch (error) { showStartError(error, false); }
}

async function deployFromMenu(heroId, hideMenu) {
  let fog;
  try {
    CWDiag.checkpoint('deploy', heroId);
    menuShowcase?.depart();
    fog = createEntryFog(document.getElementById('entry-fog'));
    await fog.animate(1, 950);
    menuShowcase?.stop(); menuShowcase = null;
    hideMenu();
    showLoading(0, 'loadRenderer');
    await paintLoadingScreen();
    await prepareBattle(heroId);
    showLoading(3, 'loadFrame');
    await paintLoadingScreen();
    // Populate the initial instance batches without advancing the battle clock.
    UI.gp.waitNeutral = true;
    R.frameDt = 0;
    CWDiag.checkpoint('first-render.begin');
    step(0);
    R.fade = 1;
    applyCamera();
    renderFrame();
    UI.draw();
    firstBattleDraw = false; CWDiag.checkpoint('first-render.ok');
    showLoading(4, 'loadReady');
    await paintLoadingScreen();
    document.getElementById('load').hidden = true;
    let lastDraw;
    await fog.animate(0, 1150, now => {
      lastDraw ??= now;
      const elapsed = now - lastDraw;
      if (elapsed < FRAME_MIN_MS) return;
      lastDraw = now;
      // One battle draw on the fog's clock; the normal loop starts only after handoff.
      const dt = Math.min(.05, elapsed / 1000);
      R.frameDt = dt;
      step(dt, dt, true);
      applyCamera();
      renderFrame();
      UI.draw();
    });
    fog.finish();
    enableBattle();
  } catch (error) {
    menuShowcase?.stop(); menuShowcase = null;
    fog?.finish();
    hideMenu();
    showStartError(error, true);
  }
}

installGameCursors();
BATTLE_SETTINGS.init();
AU.setScore(BEACON_VIGIL);
AU.setPaused(document.hidden);
document.addEventListener('visibilitychange', () => AU.setPaused(document.hidden));
document.documentElement.lang = I18N.lang === 'zh' ? 'zh-CN' : I18N.lang;
// Preserve existing direct links and the benchmark's manual stepping contract.
const directBattle = HASH.manual || HASH.ff || HASH.map || HASH.play || HASH.batch ||
  ['seed', 'level', 'board', 'biome', 'phase', 'cam', 'k'].some(key => HASH[key] !== undefined);
CWDiag.checkpoint(directBattle ? 'entry.direct' : 'entry.menu');
if (directBattle) {
  if (HASH.manual || HASH.ff) startDirect();
  else requestAnimationFrame(() => setTimeout(startDirect, 0));
} else {
  document.getElementById('load').hidden = true;
  const menu = document.getElementById('main-menu');
  initMainMenu(deployFromMenu);
  const fallback = document.getElementById('menu-graphics-fallback'), retry = document.getElementById('menu-graphics-retry');
  function startBackground() {
    if (menu.inert || menu.hidden) return;
    retry.disabled = true;
    menuShowcase = startMenuShowcase(menu, WEST_BRIDGE_SHOWCASE, ensureGameRenderer, {
      live() { delete menu.dataset.fallback; fallback.hidden = true; },
      unavailable() {
        menu.dataset.fallback = ''; fallback.hidden = false; retry.disabled = false;
        // The vendor constructor registers listeners before acquiring GL. Discard that failed
        // canvas before another attempt so it cannot receive future restore events.
        if (!R.renderer) { const old = document.getElementById('gl'); old.replaceWith(old.cloneNode(false)); }
      },
    });
    if (!menuShowcase) { fallback.hidden = true; } // Reduced motion: don't offer a retry loop.
  }
  retry.onclick = () => { CWDiag.mark('showcase.retry'); startBackground(); };
  startBackground();
}

CWDiag.booted();
