// Shared battle state, reset per board by the game rules.
const G = {
  B: null, stage: null, heroId: null, t: 0, gold: 0, lives: 20, maxLives: 20, wave: 0, slain: 0, level: 0, run: 1,
  fallen: [], towers: [], mons: [], men: [], arrows: [], shells: [], stuck: [], spellBolts: [], retinue: null, hbars: [], phase: 'play',
};
