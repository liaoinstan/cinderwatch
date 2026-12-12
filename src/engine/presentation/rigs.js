// ============================================================================
// engine/presentation/rigs.js — 分块实例化渲染池 (PartBatch)、物理碎块与通用角色骨架库
//
// 【动态角色渲染原理】
// - 每个身体部件（头、胸、上下肢、盾、剑、蜘蛛腿等）对应一个 PartBatch；
// - PartBatch 内部采用固定容量 InstancedMesh 块数组 (this.chunks) 链式扩容，超过上限时直接新增块而非翻倍拷贝数组；
// - 每帧在 beginParts() 后，各单位通过 xf() 计算关节局部->世界矩阵并调用 part.put(mat, flash, tint)，帧末 endParts() 批量提交 GPU；
// - 当单位死亡调用 shatter() 时，设置全局钩子 RIG_CAPTURE 拦截一次该单位的 put() 调用，即可自动将其全身零件原地转化为带抛物线弹跳的物理碎块 (DEBRIS)！
// ============================================================================

let RIG_CAPTURE = null;
// Only the focused rig needs undo slots, in case the next frame is paused.
// The next beginParts rewrites the live instances from their real hit flashes.
const focusAttrs = [], focusSlots = [], focusValues = [];
let focusCount = 0, focusTarget = null, focusAmount = 0, writingFocus = false;
function prepareModelFocus(model, amount) {
  focusTarget = model; focusAmount = amount;
}
function drawFocusableModel(model, rig) {
  if (model !== focusTarget) return rig ? rig(model) : model.def.model(model);
  writingFocus = true;
  try { return rig ? rig(model) : model.def.model(model); }
  finally { writingFocus = false; }
}
function brightenPart(attr, slot) {
  focusAttrs[focusCount] = attr; focusSlots[focusCount] = slot;
  focusValues[focusCount++] = attr.array[slot];
  attr.array[slot] += focusAmount;
}
// A frozen frame has no submissions. Only on a target change, sample that one
// rig and locate its exact Float32 transforms in the already submitted batches.
// No simulation, onDraw effects, or new GPU instances are needed.
function findFrozenPart(batch, mat) {
  const e = mat.elements, x = Math.fround(e[12]), z = Math.fround(e[14]);
  for (const {mesh, flash} of batch.chunks) {
    const a = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i++) {
      const offset = i * 16;
      if (a[offset + 12] !== x || a[offset + 14] !== z) continue;
      let k = 0;
      while (k < 16 && a[offset + k] === Math.fround(e[k])) k++;
      if (k !== 16) continue;
      brightenPart(flash, i); flash.needsUpdate = true;
      return;
    }
  }
}
findFrozenPart.allParts = true;
findFrozenPart.preservePose = true;
function focusFrozenModel(model, amount) {
  if (model === focusTarget) return;
  while (focusCount) {
    const i = --focusCount, attr = focusAttrs[i];
    attr.array[focusSlots[i]] = focusValues[i];
    attr.needsUpdate = true;
  }
  prepareModelFocus(model, amount);
  if (!model) return;
  const prev = RIG_CAPTURE;
  RIG_CAPTURE = findFrozenPart;
  try { model.def.model(model); }
  finally { RIG_CAPTURE = prev; }
}
class PartBatch {
  constructor(build, cap, o = {}) {
    const S = new Soup(); build(S); this.geo = S.build();
    this.cap = cap; this.n = 0; this.shadow = o.shadow !== false;
    this.rad = o.rad || .1;
    this.scene = R.scene; // All overflow chunks belong to the same scene as the first.
    this.chunks = [];
    this.addChunk();
    this.mesh = this.chunks[0].mesh;
    PartBatch.all.push(this);
  }
  addChunk() {
    const cap = this.cap, first = this.chunks.length === 0;
    const g = first ? this.geo : this.geo.clone();
    const m = new THREE.InstancedMesh(g, MAT.inst, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const fl = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); fl.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFlash', fl);
    m.frustumCulled = false; m.castShadow = first ? this.shadow : this.mesh.castShadow; m.receiveShadow = true; m.count = 0;
    this.scene.add(m);
    const ch = { mesh: m, flash: fl };
    this.chunks.push(ch);
    return ch;
  }
  put(mat, flash = 0, tint = null) {
    if (RIG_CAPTURE) {
      if (this.shatterPart !== false || RIG_CAPTURE.allParts) RIG_CAPTURE(this, mat, tint);
      return;
    }
    const ci = (this.n / this.cap) | 0, i = this.n - ci * this.cap;
    this.n++;
    const ch = ci < this.chunks.length ? this.chunks[ci] : this.addChunk(), m = ch.mesh;
    mat.toArray(m.instanceMatrix.array, i * 16);
    const c = m.instanceColor.array;
    if (tint) { c[i * 3] = tint[0]; c[i * 3 + 1] = tint[1]; c[i * 3 + 2] = tint[2]; } else { c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = 1; }
    ch.flash.array[i] = flash;
    if (writingFocus) brightenPart(ch.flash, i);
  }
  end() {
    const cap = this.cap;
    for (let ci = 0, len = this.chunks.length; ci < len; ci++) {
      const ch = this.chunks[ci], m = ch.mesh, cnt = Math.max(0, Math.min(cap, this.n - ci * cap));
      m.count = cnt; m.visible = cnt > 0;
      if (cnt > 0) {
        for (const a of [m.instanceMatrix, m.instanceColor, ch.flash]) { a.clearUpdateRanges(); a.addUpdateRange(0, cnt * a.itemSize); a.needsUpdate = true; }
      }
    }
  }
}
PartBatch.all = [];
function beginParts() {
  focusCount = 0; focusTarget = null;
  for (const b of PartBatch.all) b.n = 0;
}
function endParts() { for (const b of PartBatch.all) b.end(); }

const _rq = new THREE.Quaternion(), _re = new THREE.Euler(), _rv = new THREE.Vector3(), _rs = new THREE.Vector3(), _rm = new THREE.Matrix4();
const _M = []; for (let i = 0; i < 28; i++) _M.push(new THREE.Matrix4());
function xf(out, parent, px, py, pz, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
  _rq.setFromEuler(_re.set(rx, ry, rz, 'XYZ')); _rm.compose(_rv.set(px, py, pz), _rq, _rs.set(sx, sy, sz));
  if (parent) out.multiplyMatrices(parent, _rm); else out.copy(_rm); return out;
}

const SPEC = {
  skel: { hip: .6, pelvisH: .12, torsoH: .46, shX: .21, shY: .42, uArm: .27, lArm: .29, hipX: .085, uLeg: .29, lLeg: .3, stride: .62, lean: .12, stoop: .1, eyeX: .058, eyeY: .185, eyeZ: .15, top: 1.42 },
  foot: { hip: .59, pelvisH: .1, torsoH: .46, shX: .23, shY: .4, uArm: .27, lArm: .27, hipX: .09, uLeg: .29, lLeg: .29, stride: .55, lean: .06, stoop: 0, eyeX: 0, eyeY: 0, eyeZ: 0, top: 1.4 },
  ogre: { hip: .43, pelvisH: .08, torsoH: .5, shX: .3, shY: .43, uArm: .25, lArm: .3, hipX: .12, uLeg: .21, lLeg: .21, stride: .5, lean: .1, stoop: .14, eyeX: .055, eyeY: .125, eyeZ: .15, top: 1.2 },
  golem: { hip: .5, pelvisH: .1, torsoH: .56, shX: .36, shY: .44, uArm: .26, lArm: .38, hipX: .15, uLeg: .22, lLeg: .24, stride: .42, lean: .1, stoop: .16, eyeX: .04, eyeY: .1, eyeZ: .16, top: 1.35 },
};
const SKEL_EYE = [.058, .185, .152, .07], OGRE_EYE = [.055, .125, .15, .06], BUG_EYE = [.05, .055, .19, .035];

// Four flush facets: the iris cannot flicker against an overlapping eye surface.
function addInsetEye(S, x, y, z, halfWidth, halfHeight, sclera, iris) {
  const side = Math.sign(x), p = (u,v) => [x+u*halfWidth, y+(v+side*u*.15)*halfHeight, z-side*u*halfWidth*.32];
  const bl=p(-.36,-.73), br=p(.36,-.73), tr=p(.36,1), tl=p(-.36,1);
  S.tri(p(-1,0),bl,tl,sclera,L_PLAIN,.8);
  S.quad(bl,br,tr,tl,iris,L_PLAIN,.8);
  S.tri(br,p(1,0),tr,sclera,L_PLAIN,.8);
}

// The chest meshes are authored in the old torso coordinate space. Rebase
// geometry once, not per soldier. All biped kits use the same 14 body joints.
function finishHumanoidKit(k, seam) {
  k.waistHeight = seam;
  k.torso.geo.translate(0,-seam,0);
  k.waist.shatterPart = k.boot.shatterPart = false;
  return k;
}

function humanKit(style, cap) {
  const k = {}, limb = cap * 2;
  if (style === 'skel' || style === 'giant') {
    const G = style === 'giant', bone = G ? mulC(COL.bone, .82) : COL.bone, bd = G ? mulC(COL.boneD, .8) : COL.boneD, o = () => ({ l: L_BONE, jit: .05 });
    k.pelvis = new PartBatch(S => { S.box(.27, .1, .15, 0, 0, 0, bd, o()); S.box(.08, .13, .08, 0, .09, -.01, bone, o()); if (G) { for (const s of [-1, 1]) S.box(.1, .16, .17, s * .14, -.02, 0, bone, o()); clothPanel(S, { x0: -.13, x1: .13, yTop: -.03, len: .3, z: .09, col: mulC(COL.clothD, 1.4), rng: makeRng(5), sway: 0, nx: 3, ny: 4 }); } }, cap, { rad: .1 });
    k.waist = new PartBatch(S => { S.box(.07,.16,.07,0,.073,-.03,bd,o()); }, cap, {rad:.09,shadow:false});
    k.torso = new PartBatch(S => {
      S.box(.07,.31,.07,0,.275,-.03,bd,o());
      const ribs = G ? [.1, .16, .22, .28, .34] : [.15, .24, .33];
      for (const y of ribs) { S.box(.31 - (.34 - y) * .25, G ? .04 : .055, .21, 0, y, .01, bone, o()); }
      S.box(.39, .07, .12, 0, .43, 0, bone, o()); S.box(.06, .25, .03, 0, .25, .11, bone, o());
      if (G) { for (const s of [-1, 1]) { S.cone(.05, .16, s * .2, .52, 0, bone, { n: 4, l: L_BONE }); S.cone(.04, .12, s * .13, .5, -.04, bd, { n: 4, l: L_BONE }); } for (let v = 0; v < 4; v++) S.box(.05, .03, .06, 0, .1 + v * .09, -.08, bone, o()); }
    }, cap, { rad: .16 });
    k.head = new PartBatch(S => {
      S.sph(.15, 0, .17, 0, bone, { sc: [1, .95, 1.08], l: L_BONE, w: 7, h: 5, smooth: false }); S.box(.17, .08, .14, 0, .04, .035, bd, o());
      for (const s of [-1, 1]) S.box(.066, .062, .05, s * .058, .185, .132, COL.black, { jit: 0 });
      S.box(.03, .04, .04, 0, .12, .152, COL.black, { jit: 0 });
      if (G) { for (const s of [-1, 1]) { S.seg([s * .12, .24, 0], [s * .27, .36, .03], .05, .035, bd, { l: L_BONE, n: 5 }); S.seg([s * .27, .36, .03], [s * .3, .52, .1], .035, .008, bone, { l: L_BONE, n: 5 }); } for (let t = -2; t <= 2; t++) S.box(.022, .04, .02, t * .032, .005, .1, bone, { jit: 0 }); }
    }, cap, { rad: .15 });
    k.uArm = new PartBatch(S => { S.box(.062, .25, .062, 0, -.125, 0, bone, o()); S.box(.085, .06, .085, 0, -.26, 0, bd, o()); }, limb, { rad: .06, shadow: false });
    k.lArm = new PartBatch(S => { S.box(.052, .25, .052, 0, -.125, 0, bone, o()); S.box(.08, .08, .08, 0, -.28, 0, bd, o()); }, limb, { rad: .06, shadow: false });
    k.uLeg = new PartBatch(S => { S.box(.076, .27, .076, 0, -.135, 0, bone, o()); S.box(.09, .06, .09, 0, -.28, 0, bd, o()); }, limb, { rad: .07, shadow: false });
    k.lLeg = new PartBatch(S => { S.box(.062, .28, .062, 0, -.14, 0, bone, o());  }, limb, { rad: .07, shadow: false });
    k.boot = new PartBatch(S => { S.box(.09,.05,.19,0,.005,.05,bd,o()); },limb,{rad:.07,shadow:false});
  } else if (style === 'foot') {
    const mail = COL.steel, cloth = mulC(COL.clothB, 1.75), lea = COL.leather;
    k.pelvis = new PartBatch(S => { S.box(.28, .14, .19, 0, 0, 0, mulC(COL.clothD, 1.6), { l: L_CLOTH }); S.box(.3, .05, .2, 0, .06, 0, lea, {}); }, cap, { rad: .12 });
    const fabric = {l:L_CLOTH,jit:0}, stripe = mulC(cloth,.62);
    k.waist = new PartBatch(S => { S.box(.293,.182,.192,0,.063,0,cloth,fabric); S.box(.094,.157,.2,0,.06,0,stripe,fabric); },cap,{rad:.14,shadow:false});
    k.torso = new PartBatch(S => {
      S.box(.34,.29,.22,0,.275,0,cloth,fabric); S.box(.12,.25,.229,0,.263,0,stripe,fabric);
      S.box(.42, .1, .25, 0, .4, 0, mail, { l: L_METAL, rough: .5 }); S.box(.16, .08, .16, 0, .45, 0, COL.skin, {});
    }, cap, { rad: .17 });
    k.head = new PartBatch(S => {
      S.box(.19, .2, .19, 0, .12, .0, COL.skin, { jit: .04 }); S.box(.2, .08, .1, 0, .06, -.06, mulC(COL.leather, .7), {});
      S.add(gDome(8, 3), { s: [.155, .13, .155], p: [0, .19, 0], c: mail, l: L_METAL, rough: .42 }); S.cyl(.21, .03, 0, .19, 0, mulC(mail, .85), { n: 8, l: L_METAL, rough: .42 });
      for (const s of [-1, 1]) S.box(.03, .03, .02, s * .05, .14, .098, COL.black, { jit: 0 });
    }, cap, { rad: .14 });
    k.uArm = new PartBatch(S => { S.box(.1, .26, .1, 0, -.13, 0, mail, { l: L_METAL, rough: .5 }); S.box(.13, .09, .13, 0, -.03, 0, mulC(mail, 1.1), { l: L_METAL, rough: .45 }); }, limb, { rad: .07, shadow: false });
    k.lArm = new PartBatch(S => { S.box(.085, .24, .085, 0, -.12, 0, lea, {}); S.box(.09, .08, .09, 0, -.27, 0, COL.skin, {}); }, limb, { rad: .07, shadow: false });
    k.uLeg = new PartBatch(S => { S.box(.115, .28, .115, 0, -.14, 0, mulC(COL.clothD, 1.5), { l: L_CLOTH }); }, limb, { rad: .08, shadow: false });
    k.lLeg = new PartBatch(S => { S.box(.1,.268,.1,0,-.134,0,mulC(lea,.7),{}); }, limb, { rad: .08, shadow: false });
    k.boot = new PartBatch(S => { const boot=mulC(lea,.6); S.box(.11,.07,.2,0,0,.045,boot,{jit:0}); S.box(.104,.069,.098,0,.034,-.002,boot,{jit:0}); },limb,{rad:.075,shadow:false});
  } else {
    const sk = COL.ogre, sdk = COL.ogreD;
    k.pelvis = new PartBatch(S => { S.ico(.2, 0, 0, 0, sdk, { sc: [1.15, .6, .95], d: 1 }); clothPanel(S, { x0: -.15, x1: .15, yTop: .02, len: .3, z: .17, col: COL.leather, rng: makeRng(3), sway: 0, nx: 3, ny: 4 }); clothPanel(S, { x0: -.14, x1: .14, yTop: .02, len: .24, z: -.17, col: mulC(COL.leather, .7), rng: makeRng(4), sway: 0, nx: 3, ny: 3 }); S.box(.44, .05, .36, 0, .03, 0, mulC(COL.leather, .6), {}); }, cap, { rad: .2 });
    k.waist = new PartBatch(S => { S.ico(.27,0,.17,.04,sk,{sc:[1.1,.9,1.05],d:1}); },cap,{rad:.22,shadow:false});
    k.torso = new PartBatch(S => {
      S.ico(.25, 0, .37, -.01, sk, { sc: [1.2, .75, .85], d: 1 });
      for (const s of [-1, 1]) S.ico(.11, s * .27, .45, 0, sdk, { d: 1 });
      S.sph(.1, -.27, .5, 0, COL.iron, { l: L_METAL, w: 6, h: 4, smooth: false }); for (let a = 0; a < 3; a++) S.cone(.03, .1, -.27 + Math.cos(a * 2.1) * .08, .6, Math.sin(a * 2.1) * .08, COL.ironL, { n: 4, l: L_METAL });
      S.box(.07, .5, .03, .08, .25, .29, mulC(COL.leather, .7), { r: [0, 0, .5] });
    }, cap, { rad: .28 });
    k.head = new PartBatch(S => {
      S.ico(.13, 0, .1, .02, sk, { sc: [1.05, .95, 1.0], d: 1 }); S.box(.19, .07, .13, 0, .03, .08, sdk, { jit: 0 }); S.box(.22, .04, .08, 0, .15, .09, sdk, { jit: 0 });
      for (const s of [-1, 1]) { S.cone(.022, .09, s * .07, .08, .15, COL.bone, { n: 4, l: L_BONE }); S.box(.045, .03, .03, s * .055, .125, .125, COL.black, { jit: 0 }); S.box(.04, .09, .03, s * .15, .12, 0, sdk, { r: [0, 0, s * -.4] }); }
    }, cap, { rad: .13 });
    k.uArm = new PartBatch(S => { S.ico(.1, 0, -.12, 0, sk, { sc: [1, 1.5, 1], d: 1 }); }, limb, { rad: .1, shadow: false });
    k.lArm = new PartBatch(S => { S.ico(.09, 0, -.12, 0, sk, { sc: [1, 1.5, 1], d: 1 }); S.ico(.085, 0, -.27, 0, sdk, { d: 1 }); S.box(.2, .06, .2, 0, -.18, 0, COL.leather, {}); }, limb, { rad: .1, shadow: false });
    k.uLeg = new PartBatch(S => { S.ico(.11, 0, -.1, 0, sk, { sc: [1, 1.35, 1.05], d: 1 }); }, limb, { rad: .1, shadow: false });
    k.lLeg = new PartBatch(S => { S.ico(.095, 0, -.1, 0, sk, { sc: [1, 1.3, 1], d: 1 }); }, limb, { rad: .1, shadow: false });
    k.boot = new PartBatch(S => { S.box(.17,.07,.26,0,0,.05,sdk,{}); },limb,{rad:.1,shadow:false});
  }
  return finishHumanoidKit(k, style === 'ogre' ? .21 : .145);
}

function golemKit(cap) {
  const k = {}, limb = cap * 2, c = [.34, .34, .37], cd = [.22, .22, .25], gl = [1, .9, .8], rk = () => ({ l: L_ROCK, jit: .08 });
  k.pelvis = new PartBatch(S => { S.rock(.2, 0, 0, 0, cd, { sq: .7 }); }, cap, { rad: .2, shadow: false });
  k.waist = new PartBatch(S => { S.rock(.3,0,.2,0,c,{sq:.9}); },cap,{rad:.26,shadow:false});
  k.torso = new PartBatch(S => {
    S.rock(.27, 0, .4, -.02, c, { sq: .7 }); S.rock(.13, -.1, .56, -.12, cd, { sq: .9 });
    for (const s of [-1, 1]) S.rock(.19, s * .33, .44, 0, cd, { sq: .8 });
    S.box(.035, .26, .03, .06, .26, .28, gl, { emis: .1, jit: 0, r: [0, 0, .35] }); S.box(.03, .18, .03, -.07, .3, .28, gl, { emis: .1, jit: 0, r: [0, 0, -.5] }); S.box(.03, .14, .03, 0, .14, .27, gl, { emis: .1, jit: 0, r: [0, 0, 1.2] });
  }, cap, { rad: .3 });
  k.head = new PartBatch(S => { S.rock(.14, 0, .1, .03, c, { sq: .85 }); S.box(.22, .05, .1, 0, .17, .1, cd, rk()); S.box(.15, .035, .03, 0, .1, .155, gl, { emis: .22, jit: 0 }); }, cap, { rad: .14, shadow: false });
  k.uArm = new PartBatch(S => { S.rock(.13, 0, -.12, 0, c, { sq: 1.25 }); }, limb, { rad: .12, shadow: false });
  k.lArm = new PartBatch(S => { S.rock(.17, 0, -.15, 0, c, { sq: 1.15 }); S.rock(.15, 0, -.36, .02, cd, { sq: .9 }); }, limb, { rad: .15, shadow: false });
  k.uLeg = new PartBatch(S => { S.rock(.15, 0, -.1, 0, cd, { sq: 1.1 }); }, limb, { rad: .13, shadow: false });
  k.lLeg = new PartBatch(S => { S.rock(.15, 0, -.12, 0, c, { sq: 1.1 }); }, limb, { rad: .13, shadow: false });
  k.boot = new PartBatch(S => { S.box(.24,.1,.32,0,0,.04,cd,rk()); },limb,{rad:.14,shadow:false});
  return finishHumanoidKit(k,.24);
}

// 按需惰性创建共享骨架（仅当存在使用该骨架的单位时才分配显存）
function ensureInfantryRigs() {
  if (!KIT.skel) KIT.skel = humanKit('skel', 96);
  if (!KIT.foot) KIT.foot = humanKit('foot', 40);
}
function ensureHumanKits() {
  ensureInfantryRigs();
  if (!KIT.giant) { KIT.giant = humanKit('giant', 2); for (const k of ['uArm', 'lArm', 'uLeg', 'lLeg']) KIT.giant[k].mesh.castShadow = true; }
  if (!KIT.ogre) KIT.ogre = humanKit('ogre', 30);
  if (!KIT.golem) KIT.golem = golemKit(8);
}
function ensureSlimeKit() {
  if (KIT.slime) return;
  KIT.slime = { body: new PartBatch(S => {
    S.add(gDome(10, 5), { s: [.5, .46, .5], p: [0, 0, 0], c: COL.slime, smooth: true, rough: .32, jit: 0, emis: .006, c2: [COL.slimeD[0], COL.slimeD[1], COL.slimeD[2], v => smooth(.3, .0, v.y)] });
    S.cyl(.5, .05, 0, .0, 0, COL.slimeD, { n: 10, rough: .32, rt: .96 });
    S.ico(.17, .04, .16, -.02, mulC(COL.slimeD, .6), { d: 1, rough: .4, sc: [1, .8, 1] });
    for (const s of [-1, 1]) S.box(.07, .09, .03, s * .13, .2, .42, COL.black, { jit: 0, r: [-.35, 0, 0] });
  }, 80, { rad: .3 }) };
}
function ensureBatKit() {
  if (KIT.bat) return;
  KIT.bat = {
    body: new PartBatch(S => { S.ico(.11, 0, 0, 0, COL.bat, { sc: [.9, .9, 1.4], d: 1 }); for (const s of [-1, 1]) { S.cone(.03, .1, s * .05, .1, .1, COL.bat, { n: 4 }); S.box(.02, .02, .02, s * .04, .03, .15, COL.black, { jit: 0 }); } }, 50, { rad: .1 }),
    wing: new PartBatch(S => {
      const c = mulC(COL.bat, 1.25), c2 = mulC(COL.bat, .8), pts = [[0, 0, .1], [.2, .03, .14], [.46, .02, .06], [.4, 0, -.06], [.27, 0, -.02], [.2, 0, -.14], [.1, 0, -.06], [0, 0, -.12]];
      for (let i = 1; i < pts.length - 1; i++) { S.tri(pts[0], pts[i + 1], pts[i], i & 1 ? c : c2, L_PLAIN, .9); S.tri(pts[0], pts[i], pts[i + 1], i & 1 ? c : c2, L_PLAIN, .9); }
      S.seg([0, 0, .1], [.46, .02, .06], .014, .008, c2, { n: 3 });
    }, 100, { rad: .1 }),
  };
}
function ensureSpiderKit() {
  if (KIT.spider) return;
  KIT.spider = {
    body: new PartBatch(S => {
      const c = [.3, .27, .27], cd = [.19, .17, .18];
      S.ico(.2, 0, .03, -.2, c, { sc: [.95, .8, 1.25], d: 1 }); S.ico(.13, 0, 0, .08, cd, { sc: [1, .72, 1.1], d: 1 });
      S.box(.07, .02, .13, 0, .19, -.2, [1, .25, .12], { emis: .12, jit: 0 });
      for (const s of [-1, 1]) { S.cone(.025, .1, s * .045, -.06, .2, C(0x1a1414), { n: 4, r: [PI - .5, 0, 0] }); for (const [ex, ey, ez] of [[.035, .06, .19], [.075, .05, .16]]) S.box(.022, .022, .02, s * ex, ey, ez, COL.black, { jit: 0 }); }
    }, 70, { rad: .2 }),
    leg: new PartBatch(S => { const c = [.2, .18, .19]; S.seg([0, 0, 0], [.2, .15, 0], .024, .02, c, { n: 4 }); S.seg([.2, .15, 0], [.4, -.17, 0], .02, .009, c, { n: 4 }); }, 560, { rad: .05, shadow: false }),
  };
}

registerKit(ensureHumanKits);

const RIGOUT = { headM: _M[3], torsoM: _M[17], handR: new THREE.Vector3(), handL: new THREE.Vector3(), tip: new THREE.Vector3(), torch: new THREE.Vector3() };
function rigSlime(e) {
  const s = e.scale || 1, h = e.hop || 0, fl = e.flash || 0;
  let sy = 1, y = 0;
  if (h < .22) sy = 1 - .3 * easeOut(h / .22);
  else if (h < .6) { const u = (h - .22) / .38; sy = .7 + .62 * Math.sin(Math.min(1, u * 1.6) * HPI) - .12 * u; y = Math.sin(u * PI) * .34; }
  else if (h < .76) { const u = (h - .6) / .16; sy = 1.2 - .5 * Math.sin(u * PI) - .2 * u; }
  else sy = 1 + .04 * Math.sin((h - .76) / .24 * TAU);
  sy *= 1 - (e.flinch || 0) * .25; const sx = 1 / Math.sqrt(Math.max(.4, sy));
  const M0 = xf(_M[0], null, e.x, e.y + y * s, e.z, 0, e.yaw, 0, s * sx, s * sy, s * sx);
  KIT.slime.body.put(M0, fl, e.tint); return M0;
}
function rigBat(e, K = KIT.bat, wx = .06, wy = .02) {
  const s = e.scale || 1, fl = e.flash || 0, f = Math.sin(e.ph), tint = e.tint || null;
  const M0 = xf(_M[0], null, e.x, e.y + Math.sin(e.ph * .5) * .08, e.z, -.25 + (e.flinch || 0) * .8, e.yaw, Math.sin(e.ph * .25) * .15, s, s, s);
  K.body.put(M0, fl, tint);
  K.wing.put(xf(_M[1], M0, wx, wy, 0, 0, 0, f * .85 + .15), fl, tint);
  K.wing.put(xf(_M[2], M0, -wx, wy, 0, 0, 0, -(f * .85 + .15), -1, 1, 1), fl, tint);
  return M0;
}
function rigSpider(e) {
  const K = KIT.spider, s = e.scale || 1, fl = e.flash || 0, ph = e.ph, mv = e.mv, Z = [.15, .08, 0, -.08], A = [1.0, .4, -.3, -.9];
  const M0 = xf(_M[0], null, e.x, e.y + (.19 + Math.abs(Math.sin(ph * 2)) * .015 * mv) * s, e.z, -(e.flinch || 0) * .3, e.yaw, Math.sin(ph) * .04 * mv, s, s, s);
  K.body.put(M0, fl, e.tint);
  for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {
    const g = ((i + (sd > 0 ? 0 : 1)) & 1) ? PI : 0, a = A[i] + Math.sin(ph * 2 + g) * .32 * mv, lift = Math.max(0, Math.cos(ph * 2 + g)) * .3 * mv;
    K.leg.put(xf(_M[1 + i * 2 + (sd > 0 ? 0 : 1)], M0, sd * .09, 0, Z[i], 0, sd > 0 ? -a : PI + a, lift), fl, e.tint);
  }
  return M0;
}

const DEB = [];
const _dq = new THREE.Quaternion(), _ds = new THREE.Vector3(), _dm = new THREE.Matrix4();
function addDebris(batch, mat, tint, vx, vy, vz, spin, life, o = {}, pool = DEB, range = rr) {
  if (!batch || pool.length > 520) return null;
  const d = { batch, p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), vx, vy, vz, w: new THREE.Vector3(range(-1, 1), range(-1, 1), range(-1, 1)).normalize(), ws: spin, life, max: life, tint: tint ? tint.slice() : null, rad: o.rad || batch.rad, rest: false, coin: o.coin || 0, bounce: o.bounce === undefined ? .32 : o.bounce, flash: o.flash || 0, goo: o.goo || 0, hold: o.hold || 0 };
  mat.decompose(d.p, d.q, d.s); d.rad *= Math.max(d.s.x, d.s.y); pool.push(d); return d;
}
function shatter(rigFn, e, impulse, o = {}) {
  const ix = impulse[0], iy = impulse[1], iz = impulse[2], spread = o.spread === undefined ? 1.6 : o.spread;
  const pool = o.pool ?? DEB, range = o.range ?? rr, limit = o.limit ?? 521;
  if (pool.length >= limit) return;
  RIG_CAPTURE = (batch, mat, tint) => {
    if (pool.length >= limit) return;
    addDebris(batch, mat, tint, ix + range(-spread, spread), iy + range(.4, 2.2) * (o.up || 1),
      iz + range(-spread, spread), range(3, 11), range(3.2, 5.5) * (o.life || 1),
      { hold: o.hold ? range(0, o.hold) : 0 }, pool, range);
  };
  try { rigFn(e); } finally { RIG_CAPTURE = null; }
}
// Reverse-shatter presentation: capture once on the first visible frame, including
// boots and waist. Submit the same batches; no physics objects, extra meshes or lights.
function captureAssembly(e) {
  const parts=[], seed=(e.slot ?? 0)*.91, prev=RIG_CAPTURE;
  const capture=(batch,mat,tint)=>{
    const i=parts.length,a=i*2.39996+seed, p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
    mat.decompose(p,q,s);
    // Lower bones emerge first; equipment and head settle last.
    const height=clamp(p.y-e.y,0,1.8), spread=.32+.18*(i%4);
    parts.push({batch,tint,p,q,s,dx:Math.sin(a)*spread,dz:Math.cos(a)*spread,
      turn:new THREE.Quaternion().setFromAxisAngle(_ds.set(Math.cos(a),.32,Math.sin(a)).normalize(),(i%2?1:-1)*1.75), delay:height*.13+(i%3)*.025});
  };
  capture.allParts=true; RIG_CAPTURE=capture;
  try {e.def.model(e);} finally {RIG_CAPTURE=prev;}
  return parts;
}
function drawAssembly(e,phase) {
  const parts=e.riseParts || (e.riseParts=captureAssembly(e));
  for(const b of parts){
    const t=smooth(b.delay,1,phase),back=1-t;
    if(!t) continue; // In particular, do not show buried parts dangling under a bridge.
    _ds.set(b.p.x+b.dx*back,lerp(e.y-.32,b.p.y,t)+.18*Math.sin(t*PI),b.p.z+b.dz*back);
    _dq.identity().slerp(b.turn,back).multiply(b.q);
    _rs.copy(b.s).multiplyScalar(lerp(.16,1,smooth(0,.26,t)));
    b.batch.put(_dm.compose(_ds,_dq,_rs),0,b.tint);
  }
}
function updateDebris(dt, groundAt, onCoin, visible = inView, pool = DEB) {
  for (let i = pool.length - 1; i >= 0; i--) {
    const d = pool[i]; d.life -= dt;
    if (d.life <= 0) { swapRemove(pool, i); continue; }
    if (d.hold > 0) { d.hold -= dt; }
    else if (!d.rest) {
      d.vy -= 13 * dt; d.p.x += d.vx * dt; d.p.y += d.vy * dt; d.p.z += d.vz * dt;
      _dq.setFromAxisAngle(d.w, d.ws * dt); d.q.premultiply(_dq);
      const gy = groundAt(d.p.x, d.p.z) + d.rad;
      if (d.p.y < gy) {
        d.p.y = gy;
        if (d.goo) { d.life = 0; continue; }
        if (Math.abs(d.vy) < 1.2) { d.rest = true; d.vy = 0; } else { d.vy = -d.vy * d.bounce; }
        d.vx *= .55; d.vz *= .55; d.ws *= .5;
      }
    } else if (d.life < .9 && !d.coin) { d.p.y -= dt * .22; }
    if (d.coin && d.max - d.life > d.coin) { onCoin(d); swapRemove(pool, i); continue; }
    if (!visible(d.p.x, d.p.y, d.p.z, 1.8)) continue;
    let sc = 1; if (!d.coin && d.life < .5) sc = Math.max(.01, d.life / .5);
    _dm.compose(d.p, d.q, _ds.copy(d.s).multiplyScalar(sc));
    d.batch.put(_dm, d.flash, d.tint);
  }
}
function clearDebris() { DEB.length = 0; }
