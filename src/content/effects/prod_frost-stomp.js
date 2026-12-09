registerProductEffect({
  id: 'frost-stomp', name: '霜寒巨人 · 冰霜重踏', kind: 'area',
  play(m, r) {
    FX.shake = Math.min(1.2, FX.shake + .8);
    fxTimed(4, m.x, m.y + .08, m.z, r * 2, r * 2, .6, 1.2, 2.2, .8, .7, { ground: true });
    fxDust(m.x, m.y + .1, m.z, 16, 1.8, { speed: 4, c: [.6, .7, .85] });
    lightFlash(m.x, m.y + 1.5, m.z, 0x8fc8ff, 300, .5, 16);
  },
});
