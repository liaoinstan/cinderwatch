
// ============================================================================
// engine/90-main.js — 相机系统（含不规则边界 SDF 软限制）、主循环调度与启动入口 (boot)
//
// 【核心流程】
// - applyCamera / updateCamera : 正交微缩相机平滑追踪战场重心，亚像素对齐防抖动，并沿 playablePolygon 距离场软阻尼限位；
// - step(rdt)                  : 推进波次、AI、防御塔、怪物寻路碰撞、弹道、视锥裁剪角色绘制、粒子与动态光源池分配；
// - frame(now)                 : 驱动逻辑步进、3D 渲染管线、2D HUD 绘制及自适应分辨率调节；
// - boot()                     : 按序初始化渲染器 -> 材质 -> 灯光 -> 特效 -> 骨骼库 (initKits) -> 首关战场 -> 暴露 window.__cw。
// ============================================================================

const CAM = { yaw: PI / 4, elev: 38 * PI / 180, dist: 90, x: 0, y: 0, z: 0, zoom: 1, fx: 0, fz: 0, sx: 0, sz: 0, man: false, mx: 0, mz: 0, mzoom: 1, base: 27, aspect: 1.6, za: null };
const _cr = new THREE.Vector3(), _cu = new THREE.Vector3(), _cd = new THREE.Vector3(), _ct = new THREE.Vector3();
function applyCamera() {
  const cam = R.cam, e = CAM.elev, sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  _cd.set(Math.cos(e) * sy, Math.sin(e), Math.cos(e) * cy); _cr.set(cy, 0, -sy); _cu.set(-Math.sin(e) * sy, Math.cos(e), -Math.sin(e) * cy);
  const aspect = R.dw / R.dh, base = Math.max(R.viewH, lerp(R.fitTall, R.fitW, smooth(.62, 1.15, aspect)) / aspect), vh = base / CAM.zoom;
  CAM.base = base; CAM.aspect = aspect;
  R.px = vh / R.ih; R.viewW = vh * aspect; R.dofScale = base / R.viewH / CAM.zoom;
  _ct.set(CAM.x, CAM.y, CAM.z).addScaledVector(_cr, FX.shakeX).addScaledVector(_cu, FX.shakeY - R.shiftY + (R.hudTop || 0) / R.dh * vh * .5);
  const u = _ct.dot(_cr), v = _ct.dot(_cu), us = Math.round(u / R.px) * R.px, vs = Math.round(v / R.px) * R.px;
  R.sub.set((u - us) / R.px, (v - vs) / R.px);
  R.ditherOfs.set(((Math.round(us / R.px) % 8) + 8) % 8, ((Math.round(vs / R.px) % 8) + 8) % 8);
  _ct.addScaledVector(_cr, us - u).addScaledVector(_cu, vs - v);
  cam.left = -vh * aspect / 2; cam.right = vh * aspect / 2; cam.top = vh / 2; cam.bottom = -vh / 2; cam.near = 1; cam.far = 280;
  cam.position.copy(_ct).addScaledVector(_cd, CAM.dist); cam.up.set(0, 1, 0); cam.lookAt(_ct);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  R.focusZ = CAM.dist;
  const curBH = G.B && G.B.bh ? G.B.bh : BH;
  R.dofD = (curBH * sy * 1.4142 - _ct.x) * _cd.x - _ct.y * _cd.y + (curBH * cy * 1.4142 - _ct.z) * _cd.z;
  if (typeof WX !== 'undefined' && WX.u && WX.u.uCam) WX.u.uCam.value.set(CAM.x, CAM.z, Math.max(48, (R.viewW || 40) * 1.25));
}
function updateCamera(dt) {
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

let _vHalfW = 28, _vHalfH = 18, _vCrX = .7071, _vCrZ = -.7071, _vCuX = -.435, _vCuY = .788, _vCuZ = -.435;
function updateViewBounds() {
  const e = CAM.elev, sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  _vCrX = cy; _vCrZ = -sy;
  _vCuX = -Math.sin(e) * sy; _vCuY = Math.cos(e); _vCuZ = -Math.sin(e) * cy;
  const aspect = (R.dw / R.dh) || 1.6, base = CAM.base || 27, vh = base / (CAM.zoom || 1);
  _vHalfW = vh * aspect * .5;
  _vHalfH = vh * .5;
}
function inView(x, y, z, pad = 2.5) {
  const dx = x - CAM.x, dy = y - CAM.y, dz = z - CAM.z;
  const u = dx * _vCrX + dz * _vCrZ;
  if (u < -_vHalfW - pad || u > _vHalfW + pad) return false;
  const v = dx * _vCuX + dy * _vCuY + dz * _vCuZ;
  return v >= -_vHalfH - pad && v <= _vHalfH + pad;
}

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

const _mm = new THREE.Matrix4(), _mq = new THREE.Quaternion(), _mv = new THREE.Vector3(), _ms = new THREE.Vector3(1, 1, 1), _torch = [];
function step(rdt) {
  G.slowmo = Math.max(0, G.slowmo - rdt);
  const dt = rdt * (G.slowmo > 0 ? lerp(1, .32, sat(G.slowmo / .35)) : 1);
  G.t += dt; SH.uTime.value = G.t;
  const B = G.B;
  updateViewBounds();
  beginParts(); G.hbars.length = 0;
  updateFX(dt, G.t);
  const live = G.phase === 'play' || G.phase === 'defeat' || G.phase === 'clear';
  if (live) {
    updateWaves(dt); aiThink(dt);
    rebuildMonGrid();
    for (const t of G.towers) if (t.alive) t.update(dt);
    updateUnits(dt);
    for (let i = G.mons.length - 1; i >= 0; i--) if (G.mons[i].dead) swapRemove(G.mons, i);
    rebuildMonGrid();
    updateProjectiles(dt);
    let drawnMons = 0;
    for (const m of G.mons) {
      if (inView(m.x, m.y + 1, m.z, 2.8 + m.rad)) { drawMonster(m, G.t); drawnMons++; }
      else if (m.torch && m.flame) { m.flame.x = m.x; m.flame.y = m.y + .9 * m.scale; m.flame.z = m.z; m.lx = m.x; m.ly = m.y + 1.1; m.lz = m.z; }
    }
    for (const f of G.men) if (!f.dead) {
      if (inView(f.x, f.y + .8, f.z, 2.2)) drawFootman(f);
      else if (f.torch && f.flame) { f.flame.x = f.x; f.flame.y = f.y + .9; f.flame.z = f.z; f.lx = f.x; f.ly = f.y + 1.1; f.lz = f.z; }
    }
    R.drawnMons = drawnMons;
    if (G.phase === 'play') {
      const k0 = (G.gold >= 70 ? 1 : .5) * (UI.manual ? 1.25 : 1);
      for (let i = 0; i < B.pads.length; i++) {
        const p = B.pads[i]; if (p.tower) continue;
        _mm.compose(_mv.set(p.x, p.y, p.z), _mq.setFromAxisAngle(_upv, p.face + Math.sin(G.t * 1.3 + i * 2.1) * .3), _ms); KIT.marker.put(_mm, 0, null);
        const w = .5 + .5 * Math.sin(G.t * 2.1 + i * 1.7), sz = 3.7 + .25 * w, a = (.55 + .45 * w) * k0;
        FX.add.push(p.x, p.y + .07, p.z, sz, sz, 0, 0, 2.6, 1.6, .55, a, 4, 0, .52, 1);
      }
    }
  }
  updateDebris(dt, FX.groundAt, d => { UI.coinFrom(d.p.x, d.p.y, d.p.z, d.value || 0); fxTimed(5, d.p.x, d.p.y, d.p.z, .5, .5, 2.4, 1.8, .6, .8, .12); });
  updatePhase(dt);
  updateCamera(dt);
  updateLights(dt, G.t, CAM.x, CAM.z);
  _torch.length = 0;
  for (const m of G.mons) {
    if ((m.torch || m.glowL) && !m.dead && inView(m.lx, m.ly, m.lz, 9.0)) {
      if (m.vis || (m.route && m.route.cave && m.route.cave.kind === 'fog' && B.playSdfAt(m.x, m.z) < 9.5)) _torch.push(m);
    }
  }
  for (const f of G.men) if (f.torch && !f.dead && inView(f.lx, f.ly, f.lz, 9.0)) _torch.push(f);
  for (const a of G.arrows) if (inView(a.lx, a.ly, a.lz, 9.0)) _torch.push(a);
  updateTorchLights(dt, _torch, CAM.x, CAM.z);
  collectMistLights();
  endParts(); endFX();
  DIRECTOR.update(rdt);
  UI.update(rdt);
  if (AU.ready) { let lit = 0; for (const t of G.towers) if (t.alive && t.em.on > .5 && t.def.spot !== false) lit++; AU.setAmbience(sat((.3 + lit * .06) * LT.beaconOn + .05), sat((G.phase === 'play' ? .5 : .85) * B.bio.wind), G.bossAlive && G.phase === 'play' ? 1 : 0); AU.update(rdt); }
}

let _last = 0, _acc = 0, _frames = 0, _fAcc = 0, _fCnt = 0, _slow = 0, _fast = 0, _hold = 0, _back = 12;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - _last < 10.5) return;
  const raw = (now - _last) / 1000, rdt = Math.min(.05, Math.max(.001, raw)); _last = now; R.frameDt = rdt;
  if (G.paused) { updateCamera(rdt); UI.update(rdt); }
  else {
    const nSteps = (G.phase === 'fogOut' || G.phase === 'fogBuild' || G.phase === 'fogIn') ? 1 : G.speed;
    for (let i = 0; i < nSteps; i++) step(rdt);
  }
  R.fade = Math.min(1, R.fade + rdt * 1.6);
  applyCamera(); renderFrame();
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
  UI.draw();
  if (document.hidden || raw > .25) { _acc = 0; _frames = 0; return; }
  _acc += raw; _frames++;
  if (_acc >= 2) {
    const ms = _acc / _frames * 1000;
    R.fpsText = (1000 / ms).toFixed(0) + ' fps  ' + R.iw + 'x' + R.ih + '  calls ' + R.renderer.info.render.calls + '  mons ' + (R.drawnMons || 0) + '/' + G.mons.length;
    if (ms > 22.5) { _slow++; _fast = 0; } else { _slow = 0; _fast = ms < 18.6 ? _fast + 1 : 0; }
    _hold -= _acc;
    if (!HASH.noscale) {
      if (_slow >= 3 && R.quality <= .55 && !R.lite) { R.lite = 1; _slow = 0; LT.moon.shadow.mapSize.set(1024, 1024); if (LT.moon.shadow.map) { LT.moon.shadow.map.dispose(); LT.moon.shadow.map = null; } }
      if (_slow >= 2 && R.quality > .55) { R.quality = Math.max(.55, R.quality - .15); resizeRenderer(); _slow = 0; _hold = _back; _back = Math.min(480, _back * 2); }
      else if (_fast >= 3 && R.quality < 1 && _hold <= 0) { R.quality = Math.min(1, R.quality + .15); resizeRenderer(); _fast = 0; }
    }
    _acc = 0; _frames = 0;
  }
}

async function boot() {
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches && !HASH.noscale) R.quality = .85;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) FX.shakeK = .25;
  initRenderer(); initMaterials(); resizeRenderer(); initLights(); initFX(); initWeather(); initKits();
  KIT.marker = new PartBatch(S => {
    const gold = mulC(COL.gold, .85), amber = C(0xc9682a);
    S.box(.08, 1.15, .08, 0, .57, 0, COL.woodD, { l: L_WOOD, r: [0, 0, .05] }); S.cone(.07, .14, .03, 1.2, 0, COL.brass, { n: 4, l: L_METAL, emis: .05 });
    for (const [order, nz] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 3, 2, 0, 2, 1], -1]]) { const q = [[.06, 1.1, 0], [.06, .68, 0], [.44, .78, 0], [.62, .89, 0]], cols = [gold, amber, amber, gold]; for (const k of order) S.v(q[k][0], q[k][1], q[k][2], 0, 0, nz, cols[k][0], cols[k][1], cols[k][2], q[k][0] * .5, q[k][1] * .5, L_CLOTH, .9, 0, .05); }
    S.rock(.12, -.2, .04, .15, C(0x767b88), {}); S.rock(.09, .22, .03, -.12, C(0x4c505c), {});
  }, 14, { rad: .1 });
  G.boardSeed = HASH.seed ? +HASH.seed : 1 + Math.floor(Math.random() * 9000);
  G.boardIndex = +(HASH.board || 0); G.level = +(HASH.level || 0);
  { const bi = HASH.biome === undefined ? -1 : BIOMES.findIndex(b => b.key === HASH.biome || b.name.toLowerCase() === String(HASH.biome).toLowerCase()); BIOME.start = (bi >= 0 ? bi : HASH.biome !== undefined && isFinite(+HASH.biome) ? +HASH.biome : HASH.seed ? 0 : Math.floor(Math.random() * BIOMES.length)) - G.boardIndex; }
  const initCustom = mapForLevel(G.level);
  const B = G.B = initCustom && initCustom.batchInitialBuild
    ? await buildBoardBatched(G.boardSeed++, G.boardIndex++, initCustom, (stage, n) => {
      const ld = document.getElementById('load'); if (ld) ld.textContent = `正在生成战场 · ${stage} · 第 ${n} 批`;
    }) : buildBoard(G.boardSeed++, G.boardIndex++, initCustom);
  UI.init();
  DIRECTOR.bindStage(initCustom);
  R.scene.add(B.group); activateBoard(B, true);
  beginBattle(true);
  window.addEventListener('resize', resizeRenderer);
  window.addEventListener('orientationchange', () => setTimeout(resizeRenderer, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeRenderer);
  R.canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  R.canvas.addEventListener('webglcontextrestored', () => location.reload());
  document.addEventListener('visibilitychange', () => { AU.setPaused(document.hidden); UI.dropTouches(); if (!document.hidden) { _last = performance.now(); UI.keepAwake(); } });
  window.addEventListener('blur', () => UI.dropTouches());
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => setTimeout(resizeRenderer, 60));
  window.__cw = { G, R, CAM, UI, LT, FX, AI, PX, MON, ROSTER, TOWER, TOWER_KINDS, BIOMES, CUSTOM_MAPS, TRAIT, DIRECTOR, CTX, I18N, registerMonster, registerTower, registerStage, step, setPhase, spawnMonster, hitMonster, camPan, camZoomAt, MAT, tick(dt, render) { R.frameDt = dt; step(dt); R.fade = 1; applyCamera(); if (render) renderFrame(); UI.draw(); }, bench(n = 40) { const gl = R.renderer.getContext(), px = new Uint8Array(4); applyCamera(); renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let i = 0; i < n; i++) { applyCamera(); renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t0) / n).toFixed(2); }, build(i, kind, lvl) { const pad = G.B.pads[i]; if (pad.tower) return; G.gold += 999; const t = buildTower(pad, kind, false); for (let k = 0; k < 90; k++) step(1 / 30); for (let l = 0; l < (lvl || 0); l++) { G.gold += 999; upgradeTower(t); for (let k = 0; k < 90; k++) step(1 / 30); } return t.kind + t.lvl; } };
  if (HASH.k) G.k = +HASH.k;
  if (HASH.ff) { const n = Math.round(+HASH.ff * 30); for (let i = 0; i < n; i++) step(1 / 30); CAM.sx = CAM.fx; CAM.sz = CAM.fz; R.fade = 1; }
  if (HASH.phase) setPhase(HASH.phase);
  if (HASH.cam) { const c = HASH.cam.split(',').map(Number); window.__cw.lock = c; }
  const ld = document.getElementById('load'); if (ld) ld.remove();
  window.dispatchEvent(new Event('cw-ready'));
  if (HASH.manual) return;
  _last = performance.now();
  requestAnimationFrame(frame);
}
async function start() {
  try { await boot(); }
  catch (e) { const ld = document.getElementById('load'); if (ld) ld.innerHTML = T('webglError'); throw e; }
}
if (HASH.manual || HASH.ff) start(); else requestAnimationFrame(() => setTimeout(start, 0));
