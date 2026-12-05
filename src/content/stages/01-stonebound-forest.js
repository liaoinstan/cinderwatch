registerStage({
  mapId: 'stonebound_forest',
  startGold: 460,
  battle: {
    test: true, lives: 9999, waves: 9999, monsterCountMul: 2, randomBoss: true, heroRespawn: true,
    gateSupport: { interval: 15, min: 3, max: 6, cap: 50, roster: ['footman', 'bowman'] },
  },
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
});
