// ============================================================================
// stages/01-stonebound-forest.js — 第一关：《界碑镇·幽林边陲》
// 集成了【4倍面积双出入口交叉路网地图】与【关卡故事演出钩子 story】
// 开发者可直接在本文件的 story 对象中通过 dir（DIRECTOR 导演工具）编写剧情对话、运镜与事件
// ============================================================================

registerStage({
  id: 'stonebound_forest',
  name: { zh: '界碑镇·幽林边陲', en: 'Stonebound: Verdant Wilds' },

  // ── 故事与演出编排区（支持 async/await 剧本串联，与底层引擎完全解耦） ──
  story: {
    async onStart(dir, first) {
      // 示例开场演出：await dir.focusCam(1, 1.5, { dur: 1.8 }); await dir.say('守夜人队长', '西崖与南谷同时出现异动，守住中央古界碑！', 3.5);
    },
    async onWaveStart(dir, wave) {
      // 示例波次演出：if (wave === 3) await dir.say('斥候', '小心林间的分叉小径，魔物正在绕后！', 3.2);
    },
    async onBossSpawn(dir, boss) {
      // 示例首领登场：dir.shake(0.5); await dir.say('守夜人队长', '森林深处的庞然大物苏醒了，全军迎战！', 3.5);
    },
    async onVictory(dir) {
      // 示例通关演出：await dir.say('守夜人队长', '幽林防线稳住了，整备前往下一片疆域。', 2.4);
    },
  },

  // ── 关卡地形、路网、建筑与地标定义 ──
  map: {
    biome: 'forest',
    bh: 36,
    chunk: 9,
    startGold: 460,
    foliageSeed: 2026,
    autoFoliage: true,
    foliageMul: 3.6,

    // 2 个魔物入口：西侧悬崖魔窟（朝东）与南侧峭壁魔窟（朝北）
    caves: [
      { id: 'west',  x: -32.5, z: -9.0, ry: 0 },
      { id: 'south', x:  -9.0, z: 32.0, ry: Math.PI / 2, crag: true },
    ],

    // 2 个防守出口：北侧界碑镇主城要塞（带主烽火台）与东北侧界碑镇东林石砌城门
    gates: [
      { id: 'main', x: -9.0, z: -29.4, keep: true },
      { id: 'east', x: 17.0, z: -28.4, ry: 0 },
    ],

    // 物理路网（2 条在地图中心 [1.0, 1.5] 形成十字交叉的主干古道 + 2 条 Y 字分叉汇合支路）
    roads: [
      {
        id: 'west_east',
        fromCave: 'west',
        toGate: 'east',
        pts: [
          [-35.6, -9.0],
          [-28.5, -9.0],
          [-20.0, -7.5],
          [-10.0, -2.5],
          [  1.0,  1.5],
          [ 10.0,  4.5],
          [ 18.0,  2.5],
          [ 21.5, -7.5],
          [ 17.0,-18.5],
          [ 17.0,-28.4],
        ],
      },
      {
        id: 'south_north',
        fromCave: 'south',
        toGate: 'main',
        pts: [
          [ -9.0, 35.2],
          [ -9.0, 28.5],
          [ -6.5, 20.5],
          [ -2.5, 11.5],
          [  1.0,  1.5],
          [  2.5, -8.5],
          [ -8.5,-18.5],
          [ -9.0,-23.5],
          [ -9.0,-29.4],
        ],
      },
      {
        id: 'nw_fork',
        fromRoad: 'west_east',
        toRoad: 'south_north',
        pts: [
          [-20.0, -7.5],
          [-22.5,-17.5],
          [-15.5,-21.5],
          [ -8.5,-18.5],
        ],
      },
      {
        id: 'se_fork',
        fromRoad: 'south_north',
        toRoad: 'west_east',
        pts: [
          [ -6.5, 20.5],
          [  4.5, 19.5],
          [ 13.5, 12.0],
          [ 18.0,  2.5],
        ],
      },
    ],

    // 4 条完整怪物行进路线（覆盖 2 个入口 × 2 个出口的全部交叉与分叉组合）
    routes: [
      { cave: 'west',  gate: 'east', via: ['west_east'] },
      { cave: 'south', gate: 'main', via: ['south_north'] },
      { cave: 'west',  gate: 'main', via: ['west_east', 'nw_fork', 'south_north'] },
      { cave: 'south', gate: 'east', via: ['south_north', 'se_fork', 'west_east'] },
    ],

    // 自西南山泉向东流淌并跌落东崖瀑布的林间溪流（与两条古道相交，自动架设 2 座石拱桥）
    stream: [
      [-25.5, 12.5],
      [-13.5, 11.5],
      [ -2.5, 11.5],
      [  6.0, 12.2],
      [ 13.5, 12.0],
      [ 25.0, 15.5],
      [ 36.6, 17.5],
    ],

    // 3 处森林湖泊
    ponds: [
      { x: -15.0, z: -13.5, r: 2.2 },
      { x: -22.5, z:  22.5, r: 2.5 },
      { x:  25.5, z:  24.5, r: 2.4 },
    ],

    // 22 个精选战术塔位
    pads: [
      [ -1.0,  -2.9],
      [ -3.0,   3.5],
      [  5.8,   7.0],
      [-26.2,  -5.6],
      [-20.6,  -4.1],
      [-25.4, -12.6],
      [-12.2,   0.2],
      [-19.6, -24.2],
      [ -5.6,  27.2],
      [ -9.1,  17.9],
      [ -1.3,  17.3],
      [  0.7,  23.8],
      [ 11.2,  19.2],
      [ 12.0,   7.7],
      [ 14.8,   0.6],
      [ 24.4,  -3.2],
      [  6.0,  -8.6],
      [ -1.7, -17.2],
      [ -5.6, -24.2],
      [-12.6, -24.4],
      [ 22.4, -14.8],
      [ 20.4, -22.8],
    ],

    // 地标与村落建筑群
    props: [
      { kind: 'obelisk',    x:   5.2, z:  -2.6, ry:  0.4 },
      { kind: 'obelisk',    x:   3.8, z: -24.5, ry:  0.0 },
      { kind: 'house',      x: -18.2, z: -29.2, ry:  0.18, tall: true },
      { kind: 'house',      x: -23.2, z: -26.8, ry:  0.42, tall: false },
      { kind: 'house',      x:  -1.2, z: -29.8, ry: -0.15, tall: true },
      { kind: 'house',      x:   4.2, z: -30.2, ry:  0.08, tall: false },
      { kind: 'house',      x:   9.6, z: -29.6, ry: -0.12, tall: true },
      { kind: 'house',      x:  24.8, z: -29.2, ry: -0.28, tall: true },
      { kind: 'house',      x:  28.6, z: -25.8, ry: -0.55, tall: false },
      { kind: 'house',      x:   8.8, z: -21.5, ry:  0.35, tall: false },
      { kind: 'well',       x:   3.8, z: -20.2, ry:  0.5 },
      { kind: 'well',       x: -25.5, z: -22.2, ry: -0.4 },
      { kind: 'signpost',   x:  -5.2, z:  -3.2, ry:  0.6 },
      { kind: 'signpost',   x: -16.8, z:  -8.4, ry: -0.4 },
      { kind: 'banner',     x: -11.8, z: -28.2, ry:  0.0 },
      { kind: 'banner',     x:  -6.2, z: -28.2, ry:  0.0, blue: true },
      { kind: 'banner',     x:  14.2, z: -27.4, ry:  0.0, blue: true },
      { kind: 'banner',     x:  19.8, z: -27.4, ry:  0.0 },
      { kind: 'fence',      x: -20.5, z: -31.8, ry:  0.08, len: 5.0 },
      { kind: 'fence',      x:   4.0, z: -32.6, ry:  0.0,  len: 5.5 },
      { kind: 'fence',      x:  26.8, z: -31.5, ry: -0.12, len: 5.0 },
      { kind: 'watchtower', x: -13.5, z:   5.8, ry:  0.7 },
      { kind: 'watchtower', x:  11.8, z:  -4.2, ry: -0.8 },
      { kind: 'watchtower', x:   3.8, z:  15.6, ry:  2.2 },
      { kind: 'towerRuin',  x: -28.5, z:   2.5, ry:  0.9 },
      { kind: 'towerRuin',  x:  28.2, z:   6.8, ry: -0.6 },
      { kind: 'graveyard',  x:  27.5, z: -12.5, ry: -0.35 },
      { kind: 'statue',     x:  -8.2, z:  -8.8, ry:  0.8 },
      { kind: 'statue',     x:  19.5, z:  19.5, ry:  2.5 },
      { kind: 'palisade',   x: -29.2, z: -13.8, ry:  0.25, len: 4.2 },
      { kind: 'palisade',   x: -13.8, z:  28.5, ry:  1.45, len: 4.2 },
      { kind: 'cart',       x: -15.5, z:  18.5, ry:  0.4,  broken: true },
      { kind: 'cart',       x:  25.2, z:  -9.5, ry: -1.1,  broken: false },
    ],
  },
});
