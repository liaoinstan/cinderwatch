// 共用的战场显示：相机投影、视野、环境光与空塔位。不启动战斗或接管输入。
const CAM = { yaw: PI / 4, elev: 38 * PI / 180, dist: 90, x: 0, y: 0, z: 0, zoom: 1, fx: 0, fz: 0, sx: 0, sz: 0, man: false, mx: 0, mz: 0, mzoom: 1, base: 27, aspect: 1.6, za: null };
const _cr = new THREE.Vector3(), _cu = new THREE.Vector3(), _cd = new THREE.Vector3(), _ct = new THREE.Vector3();
function projectBoardCamera(board, far = 280) {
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
  cam.left = -vh * aspect / 2; cam.right = vh * aspect / 2; cam.top = vh / 2; cam.bottom = -vh / 2; cam.near = 1; cam.far = far;
  cam.position.copy(_ct).addScaledVector(_cd, CAM.dist); cam.up.set(0, 1, 0); cam.lookAt(_ct);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  R.focusZ = CAM.dist;
  const curBH = board && board.bh ? board.bh : BH;
  R.dofD = (curBH * sy * 1.4142 - _ct.x) * _cd.x - _ct.y * _cd.y + (curBH * cy * 1.4142 - _ct.z) * _cd.z;
  if (typeof WX !== 'undefined' && WX.u && WX.u.uCam) WX.u.uCam.value.set(CAM.x, CAM.z, Math.max(48, (R.viewW || 40) * 1.25));
}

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

const FRAME_MIN_MS = 10.5;
// Both scene owners use the same frame gate and adaptive resolution policy.
// Sampling history belongs to the owner, not to the next scene.
function createQualityGovernor() {
  let _slow = 0, _fast = 0, _hold = 0, _back = 12;
  return (ms, seconds) => {
    if (ms > 22.5) { _slow++; _fast = 0; } else { _slow = 0; _fast = ms < 18.6 ? _fast + 1 : 0; }
    _hold -= seconds;
    if (!HASH.noscale) {
      if (_slow >= 3 && R.quality <= .55 && !R.lite) { R.lite = 1; _slow = 0; LT.moon.shadow.mapSize.set(1024, 1024); if (LT.moon.shadow.map) { LT.moon.shadow.map.dispose(); LT.moon.shadow.map = null; } }
      if (_slow >= 2 && R.quality > .55) { R.quality = Math.max(.55, R.quality - .15); resizeRenderer(); _slow = 0; _hold = _back; _back = Math.min(480, _back * 2); }
      else if (_fast >= 3 && R.quality < 1 && _hold <= 0) { R.quality = Math.min(1, R.quality + .15); resizeRenderer(); _fast = 0; }
    }
  };
}

function initBoardRenderer() {
  initRenderer(); initMaterials(); resizeRenderer(); initLights(); initFX(); initWeather();
}

function lightBoard(B, lit) {
  B.flames = [];
  const b = B.beacon;
  if (!b.unlit) {
    B.beaconFlame = addFlame({ x: b.x, y: b.y - .12, z: b.z, size: 2.3, layers: 3, embers: 2.6, glow: 1.1, smoke: 5, on: lit ? 1 : 0 });
    B.flames.push(B.beaconFlame);
  }
  for (const f of B.fires) B.flames.push(addFlame(Object.assign({ x: f.x, y: f.y, z: f.z, size: f.size, embers: .5, glow: .8, on: lit ? 1 : 0 }, f.fx)));
  LT.beaconPos = b; LT.beaconOn = lit ? 1 : 0; LT.beaconLevel = 1; LT.envSrc = B.env.slice(0, LT.env.length); LT.envK = lit ? 1 : 0; setBiomeLook(B, lit);
  FX.groundAt = B.heightAt;
}

function initPadMarker() {
  KIT.marker = new PartBatch(S => {
    const gold = mulC(COL.gold, .85), amber = C(0xc9682a);
    S.box(.08, 1.15, .08, 0, .57, 0, COL.woodD, { l: L_WOOD, r: [0, 0, .05] }); S.cone(.07, .14, .03, 1.2, 0, COL.brass, { n: 4, l: L_METAL, emis: .05 });
    for (const [order, nz] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 3, 2, 0, 2, 1], -1]]) { const q = [[.06, 1.1, 0], [.06, .68, 0], [.44, .78, 0], [.62, .89, 0]], cols = [gold, amber, amber, gold]; for (const k of order) S.v(q[k][0], q[k][1], q[k][2], 0, 0, nz, cols[k][0], cols[k][1], cols[k][2], q[k][0] * .5, q[k][1] * .5, L_CLOTH, .9, 0, .05); }
    S.rock(.12, -.2, .04, .15, C(0x767b88), {}); S.rock(.09, .22, .03, -.12, C(0x4c505c), {});
  }, 14, { rad: .1 });
}

const _mm = new THREE.Matrix4(), _mq = new THREE.Quaternion(), _mv = new THREE.Vector3(), _ms = new THREE.Vector3(1, 1, 1);
function drawPadMarkers(B, t, brightness) {
  for (let i = 0; i < B.pads.length; i++) {
    const p = B.pads[i]; if (p.tower) continue;
    _mm.compose(_mv.set(p.x, p.y, p.z), _mq.setFromAxisAngle(_upv, p.face + Math.sin(t * 1.3 + i * 2.1) * .3), _ms); KIT.marker.put(_mm, 0, null);
    const w = .5 + .5 * Math.sin(t * 2.1 + i * 1.7), sz = 3.7 + .25 * w, a = (.55 + .45 * w) * brightness;
    FX.add.push(p.x, p.y + .07, p.z, sz, sz, 0, 0, 2.6, 1.6, .55, a, 4, 0, .52, 1);
  }
}
