// ============================================================================
// stages/01-stonebound-forest.js — 第一关：《界碑镇·镜月湖畔》
// 特性示范：
//   1) 不规则可游玩区域（playablePolygon 半岛山谷轮廓）+ 外围低模迷雾区（outskirts）
//   2) 东侧约占总面积 1/3 的辽阔水域（seas 镜月大湖/海湾），海岸线拍岸泡沫并直通边缘迷雾
//   3) 双形态入口：西崖实体魔窟（kind: 'cave'）+ 南境迷雾古道（kind: 'fog'，魔物从浓雾深处现身）
//   4) 关卡故事演出钩子（story）
// ============================================================================

registerStage({
  id: 'stonebound_forest',
  name: { zh: '界碑镇·镜月湖畔', en: 'Stonebound: Mirrorlake Wilds' },

  // ── 故事与演出编排区（支持 async/await 剧本串联，与底层引擎完全解耦） ──
  story: {
    async onStart(dir, first) {
      // 示例开场演出：await dir.focusCam(-8, 34, { dur: 1.8 }); await dir.say('守夜人队长', '南境湖畔浓雾深处有脚步声，西崖魔窟也在躁动！', 3.5);
    },
    async onWaveStart(dir, wave) {
      // 示例波次演出：if (wave === 3) await dir.say('斥候', '小心临湖滨海支路，魔物正借浓雾掩护分兵！', 3.2);
    },
    async onBossSpawn(dir, boss) {
      // 示例首领登场：dir.shake(0.5); await dir.say('守夜人队长', '迷雾与深林中的巨兽现身了，守住双城门！', 3.5);
    },
    async onVictory(dir) {
      // 示例通关演出：await dir.say('守夜人队长', '镜月湖防线稳住了，整备穿过迷雾前往下一片疆域。', 2.4);
    },
  },

  // ── 关卡地形、海域、不规则边界、路网与建筑定义 ──
  map: {
    biome: 'forest',
    bh: 36,
    chunk: 9,
    startGold: 460,
    battle: {
      test: true, lives: 9999, waves: 9999, monsterCountMul: 2, randomBoss: true, heroRespawn: true,
      gateSupport: { interval: 15, min: 3, max: 6, cap: 50 },
    },
    foliageSeed: 2026,
    autoFoliage: true,
    foliageMul: 3.0,

    // 不规则可游玩核心区（西依险峻山崖、北接界碑镇双门、东顺镜月大湖蜿蜒海岸线收束）
    playablePolygon: [
      [-34.5, -31.5],
      [-11.0, -34.5],
      [ 12.5, -33.5],
      [ 21.5, -24.0],
      [ 19.5,  -8.5],
      [ 15.5,   6.5],
      [ 14.5,  17.5],
      [ 10.0,  29.5],
      [ -3.0,  35.5],
      [-17.5,  34.5],
      [-32.5,  22.5],
      [-35.5,  -6.5],
    ],

    // 不可游玩外围区（低模地形 + 四向山势 + 边界生态浓雾 + 雾中叙事远景地标）
    outskirts: {
      width: 22,
      fogStart: -1.2,
      fogEnd: 16.5,
      density: 1.0,
      ridge: { north: 0.35, south: 2.2, west: 3.1, east: 0.4 },
      landmarks: [
        // 北门外薄雾中隐约可见的《界碑镇》内城屋顶群
        { kind: 'house',     x: -16.5, z: -39.5, ry:  0.15, tall: true },
        { kind: 'house',     x:  -5.5, z: -41.0, ry: -0.12, tall: true },
        { kind: 'house',     x:   4.5, z: -39.2, ry:  0.22, tall: false },
        // 东北岬角外雾中残破的远古望海石塔剪影
        { kind: 'towerRuin', x:  24.5, z: -33.5, ry: -0.4 },
      ],
    },

    // 东侧巨型水域：镜月大湖 / 迷雾海湾（占据地图东侧约 1/3 面积，并向东、南北无限延伸进浓雾）
    seas: [
      {
        id: 'mirror_sea',
        level: -0.58,
        depth: 1.75,
        shoreWidth: 4.4,
        coastNoise: 3.0,
        polygon: [
          [ 18.5, -58.0],
          [ 58.0, -58.0],
          [ 58.0,  58.0],
          [  4.5,  58.0],
          [  5.5,  36.0],
          [  8.5,  24.0],
          [ 11.5,  12.0],
          [ 13.5,   2.0],
          [ 16.5, -10.5],
          [ 17.5, -24.0],
        ],
      },
    ],

    // 2 个魔物入口：1 座西崖实体山洞（cave）+ 1 条直通南境浓雾深处的古道（fog）
    entrances: [
      { id: 'west',  kind: 'cave', x: -32.0, z: -8.5, ry: 0 },
      { id: 'south', kind: 'fog',  x:  -8.5, z: 50.0, ry: Math.PI / 2 },
    ],

    // 2 个防守出口：北侧界碑镇主城要塞 + 东北临湖石砌城门
    gates: [
      { id: 'main', x: -11.0, z: -29.4, keep: true },
      { id: 'east', x:   9.5, z: -28.4, ry: 0 },
    ],

    // 物理路网（中央十字交叉 + 西北林间分叉 + 东南临湖跨桥支路；南路起点深入 z=50 浓雾中）
    roads: [
      {
        id: 'west_east',
        fromCave: 'west',
        toGate: 'east',
        pts: [
          [-35.2, -8.5],
          [-28.5, -8.5],
          [-21.0, -7.5],
          [-12.0, -3.0],
          [ -3.0,  1.0],
          [  4.2,  2.2],
          [  9.5, -1.5],
          [ 11.8,-10.5],
          [  9.5,-19.5],
          [  9.5,-28.4],
        ],
      },
      {
        id: 'south_north',
        fromCave: 'south',
        toGate: 'main',
        pts: [
          [ -8.5, 50.0],
          [ -8.2, 42.0],
          [ -8.0, 34.5],
          [ -7.5, 22.0],
          [ -5.5, 11.5],
          [ -3.0,  1.0],
          [ -2.0, -9.0],
          [-10.5,-18.5],
          [-11.0,-24.0],
          [-11.0,-29.4],
        ],
      },
      {
        id: 'nw_fork',
        fromRoad: 'west_east',
        toRoad: 'south_north',
        pts: [
          [-21.0, -7.5],
          [-23.5,-17.0],
          [-17.5,-21.5],
          [-10.5,-18.5],
        ],
      },
      {
        id: 'se_coast',
        fromRoad: 'south_north',
        toRoad: 'west_east',
        pts: [
          [ -7.5, 22.0],
          [ -0.5, 18.5],
          [  4.0, 11.5],
          [  7.8,  5.0],
          [  9.5, -1.5],
        ],
      },
    ],

    // 4 条完整怪物行进路线
    routes: [
      { cave: 'west',  gate: 'east', via: ['west_east'] },
      { cave: 'south', gate: 'main', via: ['south_north'] },
      { cave: 'west',  gate: 'main', via: ['west_east', 'nw_fork', 'south_north'] },
      { cave: 'south', gate: 'east', via: ['south_north', 'se_coast', 'west_east'] },
    ],

    // 自西林山泉向东蜿蜒，穿过两座石拱桥后自然汇入镜月大湖河口（无悬崖断口）
    stream: [
      [-28.0, 13.0],
      [-16.5, 11.8],
      [ -5.5, 11.5],
      [  4.0, 11.5],
      [ 10.5, 11.8],
      [ 15.5, 12.2],
    ],

    // 内陆森林水潭
    ponds: [
      { x: -16.5, z: -13.5, r: 2.1 },
      { x: -22.5, z:  22.5, r: 2.4 },
    ],

    // 22 个陆地精选战术塔位（覆盖十字路口、迷雾古道渡口、双石桥与临湖防线）
    pads: [
      // 中央十字路口黄金塔位
      [ -6.2,  -4.4],
      [ -6.8,   4.2],
      [  1.4,   5.6],
      // 西崖洞口与西林分叉口防线
      [-26.5,  -5.2],
      [-20.8,  -3.8],
      [-25.8, -12.4],
      [-14.2,   0.8],
      [-20.8, -24.0],
      // 南境迷雾古道入口与南分叉口防线
      [-11.8,  30.2],
      [ -4.0,  28.5],
      [-11.2,  18.5],
      [ -2.8,  24.4],
      [  3.2,  21.0],
      // 河口双桥与东岸望海汇合口防线
      [ -0.8,   7.5],
      [  7.8,  15.2],
      [  5.8,  -2.6],
      [ 14.8,  -5.8],
      // 北主城门与北汇合口防线
      [  1.8,  -9.5],
      [ -5.5, -17.5],
      [ -7.4, -24.2],
      // 东北临湖石城门防线
      [ 14.5, -15.5],
      [ 13.4, -23.2],
    ],

    // 《界碑镇》海岸聚落与林间地标
    props: [
      // 镇守中央十字路口与迷雾古道前哨的发光古界碑
      { kind: 'obelisk',    x:   1.6, z:  -3.2, ry:  0.4 },
      { kind: 'obelisk',    x:  -3.2, z:  32.2, ry: -0.3 },
      // 连接北主城要塞与东北临湖城门的《界碑镇》聚落
      { kind: 'house',      x: -20.2, z: -29.0, ry:  0.18, tall: true },
      { kind: 'house',      x: -25.0, z: -26.5, ry:  0.42, tall: false },
      { kind: 'house',      x:  -3.2, z: -29.8, ry: -0.15, tall: true },
      { kind: 'house',      x:   2.2, z: -30.0, ry:  0.08, tall: false },
      { kind: 'house',      x:  16.2, z: -27.5, ry: -0.38, tall: true },
      { kind: 'house',      x:   3.8, z: -21.8, ry:  0.32, tall: false },
      // 水井、路牌、城门军旗与围栏
      { kind: 'well',       x:  -1.2, z: -21.2, ry:  0.5 },
      { kind: 'well',       x: -26.5, z: -21.8, ry: -0.4 },
      { kind: 'signpost',   x:  -7.2, z:   1.8, ry:  0.6 },
      { kind: 'signpost',   x: -11.2, z:  24.5, ry:  0.2 },
      { kind: 'banner',     x: -13.8, z: -28.2, ry:  0.0 },
      { kind: 'banner',     x:  -8.2, z: -28.2, ry:  0.0, blue: true },
      { kind: 'banner',     x:   6.8, z: -27.4, ry:  0.0, blue: true },
      { kind: 'banner',     x:  12.2, z: -27.4, ry:  0.0 },
      { kind: 'fence',      x: -22.5, z: -31.5, ry:  0.08, len: 5.0 },
      { kind: 'fence',      x:  -0.5, z: -32.2, ry:  0.0,  len: 5.5 },
      // 临湖灯塔式瞭望哨所、林间废墟、墓园与雕像
      { kind: 'watchtower', x:  15.1, z: -10.2, ry: -1.2 },
      { kind: 'watchtower', x: -16.5, z:   5.8, ry:  0.7 },
      { kind: 'watchtower', x:   5.2, z:  26.2, ry:  1.9 },
      { kind: 'towerRuin',  x: -28.5, z:   2.5, ry:  0.9 },
      { kind: 'graveyard',  x: -26.5, z:  16.8, ry:  0.35 },
      { kind: 'statue',     x:  -9.8, z:  -8.8, ry:  0.8 },
      { kind: 'statue',     x:  12.2, z:   3.8, ry: -1.4 },
      // 迷雾古道与西崖外侧木拒马及残破商队马车
      { kind: 'palisade',   x: -29.2, z: -13.8, ry:  0.25, len: 4.2 },
      { kind: 'palisade',   x: -13.5, z:  33.2, ry:  1.35, len: 4.2 },
      { kind: 'cart',       x: -15.5, z:  23.5, ry:  0.4,  broken: true },
      { kind: 'cart',       x:  15.2, z: -20.5, ry: -1.1,  broken: false },
    ],
  },
});
