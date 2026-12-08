// 罗恩 · 烽火领卫。基础近战英雄；指挥和战斗由游戏层接入。
const BEACON_WARDEN_RIG = { ...SPEC.foot, hip: .61, shX: .25, stride: .51 };
const WARDEN_SWORD_MOUNT = { guard: .19, tip: .812 };
let beaconWardenKit;

function buildBeaconWardenKit() {
  const plate = C(0x516272), edge = C(0x92a5b2), dark = C(0x283542), brass = C(0xcba15b);
  const leather = C(0x413132), wine = C(0x8e2432), scarlet = C(0xb7333d), gold = C(0xf6cc78);
  const beard = C(0x49362c);
  const metal = { l: L_METAL, rough: .43, jit: 0 }, cloth = { l: L_CLOTH, rough: .9, jit: 0 };
  const part = (build, rad, limb = false) => new PartBatch(build, limb ? 8 : 4, { rad });

  // A gate and a flame, repeated on the breastplate and the shield.
  function badge(S, y, z, k) {
    for (const x of [-.074, .074]) S.box(k * .024, k * .112, .012, x * k, y - .034 * k, z, brass, metal);
    S.box(k * .17, k * .023, .012, 0, y - .087 * k, z, brass, metal);
    const p = (x, dy) => [x * k, y + dy * k, z + .008];
    const a = p(-.041, -.037), b = p(.041, -.037), c = p(.065, .012), d = p(.004, .116), e = p(-.049, .034), f = p(0, .017);
    S.quad(a, b, c, f, brass, L_METAL, .4); S.quad(a, f, d, e, gold, L_METAL, .4);
    S.tri(f, c, d, gold, L_METAL, .4);
  }

  // Two articulated cloth panels, with matching cross-sections at the hinge.
  function cape(S, lower) {
    const cut = (w, y, z, notch = 0) => [[-w, y, z], [0, y + notch, z - .036], [w, y, z]];
    const a = lower ? cut(.244, 0, 0) : cut(.202, 0, .025);
    const b = lower ? cut(.259, -.278, -.065, .052) : cut(.244, -.298, 0);
    for (let i = 0; i < 2; i++) {
      S.quad(a[i], a[i + 1], b[i + 1], b[i], i ? wine : scarlet, L_CLOTH, .88);
      S.quad(a[i + 1], a[i], b[i], b[i + 1], wine, L_CLOTH, .94);
      if (lower) S.seg(b[i], b[i + 1], .009, .009, brass, { l: L_CLOTH, n: 4 });
    }
    for (const i of [0, 2]) S.seg(a[i], b[i], .009, .009, brass, { l: L_CLOTH, n: 4 });
  }

  const rig = {
    pelvis: part(S => {
      S.box(.32, .145, .22, 0, 0, 0, dark, cloth);
      S.box(.345, .055, .24, 0, .056, .006, leather, { jit: 0 });
      S.box(.076, .062, .029, 0, .056, .133, brass, metal);
      for (const s of [-1, 1]) S.box(.097, .13, .025, .106 * s, -.045, .103, plate, { ...metal, r: [-.2, 0, s * .13] });
    }, .17),
    waist: part(S => { S.box(.34,.16,.24,0,.09,0,dark,cloth); },.14),
    torso: part(S => {
      S.box(.35,.27,.25,0,.278,0,dark,cloth);
      S.ico(.256, 0, .253, .035, plate, { ...metal, d: 1, sc: [.91, .78, .54] });
      S.box(.32, .068, .203, 0, .14, .046, edge, metal);
      S.loft([[.377,.164,.119],[.408,.15,.124],[.449,.107,.099]],10,plate,metal);
      for (const s of [-1, 1]) {
        // Gather the cape over the shoulders into two clasps, leaving the gate badge clear.
        const fold=[[.241,.394,-.129],[.257,.431,.003],[.237,.403,.105],[.174,.333,.15]];
        const neck=[[.096,.416,-.10],[.108,.448,.003],[.105,.421,.091],[.091,.383,.145]];
        for(let i=0;i<3;i++){
          let q=[fold[i],neck[i],neck[i+1],fold[i+1]].map(([x,y,z])=>[s*x,y,z]);
          if(s<0) q.reverse();
          S.quad(...q,i===1?scarlet:wine,L_CLOTH,.92);
        }
        S.ico(.037, s * .133, .378, .145, brass, { ...metal, d: 1, sc:[1,1,.48] });
      }
      S.ico(.108, 0, .295, .149, dark, { ...metal, d: 1, sc: [.99, 1.15, .23] });
      badge(S, .295, .18, .68);
    }, .27),
    head: part(S => {
      S.loft([[.038,.064,.054,.033],[.125,.104,.096,.021],[.188,.099,.095,.012]],8,COL.skin);
      S.loft([[.012,.05,.045,.054],[.046,.091,.066,.058],[.077,.098,.056,.057]],8,beard);
      S.seg([0,.153,.109],[0,.103,.135],.013,.021,COL.skin,{n:5});
      for (const s of [-1, 1]) {
        S.seg([s*.018,.086,.124],[s*.072,.063,.106],.013,.016,beard,{n:5});
        addInsetEye(S,s*.044,.147,.11,.024,.008,COL.boneD,leather);
        S.seg([s*.023,.161,.114],[s*.073,.167,.091],.009,.011,beard,{n:4});
        S.box(.039, .117, .187, s * .083, .134, .009, plate, { ...metal, r: [0, 0, s * .11] });
      }
      S.add(gDome(10, 3), { ...metal, p: [0, .181, -.012], s: [.134, .118, .14], c: plate });
      S.cyl(.143, .019, 0, .181, -.012, brass, { ...metal, n: 12, rz: .15 });
      S.seg([0,.157,.136],[0,.244,.109],.014,.019,edge,{...metal,n:5});
      S.seg([0,.244,.109],[0,.294,.037],.019,.021,edge,{...metal,n:5});
      S.seg([0, .264, .082], [0, .28, -.098], .027, .036, brass, { ...metal, n: 6 });
      S.ico(.097, 0, .31, -.068, scarlet, { ...cloth, d: 1, sc: [.37, .53, 1.25] });
      S.ico(.072, 0, .28, -.148, wine, { ...cloth, d: 0, sc: [.44, .58, 1.32] });
    }, .19),
    uArm: part(S => {
      S.box(.117, .261, .115, 0, -.128, 0, dark, cloth);
      S.loft([[-.115,.086,.088],[-.094,.113,.112],[-.068,.109,.112]],8,brass,metal);
      S.loft([[-.091,.124,.125],[-.038,.133,.132],[.016,.109,.114],[.049,.069,.074]],8,edge,metal);
    }, .115, true),
    lArm: part(S => {
      S.box(.101, .243, .106, 0, -.119, 0, leather, { jit: 0 });
      S.box(.113, .151, .098, 0, -.14, .021, plate, metal);
      S.box(.118, .034, .125, 0, -.19, .019, brass, metal);
      S.box(.092, .083, .093, 0, -.263, 0, dark, { jit: 0 });
    }, .088, true),
    uLeg: part(S => {
      S.box(.133, .284, .129, 0, -.14, 0, dark, cloth);
      S.box(.128, .166, .051, 0, -.136, .065, plate, metal);
    }, .09, true),
    lLeg: part(S => {
      S.box(.109, .265, .12, 0, -.138, 0, leather, { jit: 0 });
      S.box(.116, .195, .06, 0, -.127, .051, plate, metal);
      S.ico(.075, 0, -.02, .054, edge, { ...metal, d: 1, sc: [1, .82, .6] });
    }, .11, true),
  };
  rig.boot = part(S => { S.box(.128,.061,.211,0,.006,.042,dark,{jit:0}); },.10,true);
  finishHumanoidKit(rig,.145);
  const blade = part(S => {
    S.box(.047, .161, .043, 0, -.03, 0, leather, { jit: 0 });
    S.ico(.039, 0, -.122, 0, brass, { ...metal, d: 1 });
    S.seg([-.145, .077, 0], [0, .096, 0], .027, .039, brass, { ...metal, n: 6 });
    S.seg([0, .096, 0], [.145, .077, 0], .039, .027, brass, { ...metal, n: 6 });
    const l = [-.057, .111, 0], r = [.057, .111, 0], lh = [-.041, .676, 0], rh = [.041, .676, 0], tip = [0, .812, 0];
    const front = [0, .111, .025], high = [0, .696, .017], back = [0, .111, -.025], backHigh = [0, .696, -.017];
    S.quad(l, front, high, lh, edge, L_METAL, .37); S.quad(front, r, rh, high, plate, L_METAL, .43);
    S.tri(lh, high, tip, edge, L_METAL, .37); S.tri(high, rh, tip, plate, L_METAL, .43);
    S.quad(back, l, lh, backHigh, plate, L_METAL, .43); S.quad(r, back, backHigh, rh, edge, L_METAL, .37);
    S.tri(backHigh, lh, tip, plate, L_METAL, .43); S.tri(rh, backHigh, tip, edge, L_METAL, .37);
  }, .24);
  const shield = part(out => {
    const S = new Soup();
    const shape = [[0, -.329], [.185, -.15], [.212, .179], [.135, .246], [-.135, .246], [-.212, .179], [-.185, -.15]];
    const front = shape.map(([x, y]) => [x, y, .045]), rear = shape.map(([x, y]) => [x, y, -.023]);
    const inner = shape.map(([x, y]) => [x * .86, y * .88, .075]);
    for (let i = 0; i < shape.length; i++) {
      const j = (i + 1) % shape.length;
      S.quad(rear[i], rear[j], front[j], front[i], dark, L_METAL, .68);
      S.quad(front[i], front[j], inner[j], inner[i], brass, L_METAL, .41);
      S.tri(inner[i], inner[j], [0, 0, .091], i % 2 ? wine : scarlet, L_CLOTH, .79);
      if (i) S.ico(.018, front[i][0] * .925, front[i][1] * .931, .068, gold, { ...metal, d: 0 });
      S.tri(rear[j], rear[i], [0, 0, -.023], leather, L_WOOD, .9);
    }
    badge(S, .024, .096, 1.16);
    // Clear the forward knuckles in the shield guard pose; the grip bridges the gap.
    S.box(.048, .168, .069, -.078, .012, -.05, leather, { jit: 0 });
    out.merge(S, { p: [0, 0, .11] });
  }, .26);
  return { rig, blade, shield, upper: part(S => cape(S, false), .24), lower: part(S => cape(S, true), .25),
    upperM: new THREE.Matrix4(), lowerM: new THREE.Matrix4() };
}

registerSoldier({
  armorTraining:['heavy','light'],
  id: 'hero-beacon-warden', motion: HUMANOID.hero, name: '罗恩 · 烽火领卫', enName: 'Rowan · Beacon Warden', hero: true, heroOrder:1, attackPose: 'melee',
  profile: {
    'zh': { role: '近战先锋',
      story: '烽火一亮，罗恩就知道边境失守了。他照例提起门边的盾，走到城门外等候第一声战鼓。',
      traits: '烽火鼓舞：周围 5 格内的友军生命上限和伤害提高 25%，攻速和移速提高 20%，身上泛起淡红光。罗恩本人不受加成。' },
    'zh-TW': { role: '近戰先鋒',
      story: '烽火一亮，羅恩就知道邊境失守了。他照例提起門邊的盾，走到城門外等候第一聲戰鼓。',
      traits: '烽火鼓舞：周圍 5 格內的友軍生命上限和傷害提高 25%，攻速和移速提高 20%，身上泛起淡紅光。羅恩本人不受加成。' },
    'en': { role: 'Melee vanguard',
      story: 'When the border beacon flares, Rowan takes the shield from beside his door and goes outside the gate to wait for the first drumbeat.',
      traits: 'Beacon Rally: allies within 5 tiles glow faintly red and gain 25% maximum health and damage, plus 20% attack and movement speed. Rowan himself is not affected.' },
  },
  portraitGrid: [
    '......eee....',
    '.....eEEed...',
    '....oSSso....',
    '...oSSSsoo...',
    '...oGGGgko...',
    '...oBoBosoo..',
    '...oBBbbkoo..',
    '....owwkoe...',
    '..oSsoookeo..',
    '.oSsGkSoeedo.',
    '.oskGSSoseeo.',
    '..oksskooeeo.',
  ],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:420, attackPower:24, moveSpeed:3.25, physicalResist:.20, magicResist:.12, slowResist:.20, regenFlat:67.2 },
  atkT: .60, reach: .34, rad: .34, mass: 10, hitH: .98, scale: 1.12,
  basicAttack:{kind:'melee'},
  passive: HERO_TRAIT.allyAura({ radius:5, health:1.25, damage:1.25, attackRate:1.2, move:1.2, glow:[1.5,.08,.055,.26] }),
  initKit() { beaconWardenKit = buildBeaconWardenKit(); },
  model(e, rig = rigHumanoid) {
    const k = beaconWardenKit, fl = e.flash || 0, mv = e.mv || 0, ph = e.ph || 0;
    e.weapon = k.blade; e.shield = k.shield; e.wScale = 1;
    const head = rig(k.rig, BEACON_WARDEN_RIG, e, WARDEN_SWORD_MOUNT);
    const swing = e.atk >= 0 ? Math.sin(PI * sat(e.atk)) : 0;
    const wave = Math.sin(ph), lift = .12 + mv * (.32 + .08 * wave) + .38 * swing + .16 * (e.flinch || 0);
    xf(k.upperM, RIGOUT.torsoM, 0, .4, -.134, lift, .06 * wave * mv - .18 * swing, 0);
    xf(k.lowerM, k.upperM, 0, -.298, 0, .10 + .14 * Math.sin(ph - .8) * mv, -.08 * Math.sin(ph) * mv, .045 * wave);
    k.upper.put(k.upperM, fl); k.lower.put(k.lowerM, fl);
    return head;
  },
});
