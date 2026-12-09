registerProductEffect({
  id: 'magma-rage', name: '熔岩巨像 · 狂暴', kind: 'state',
  enter(m) {
    fxEmbers(m.x, m.y + 2, m.z, 40, 1.2);
    FX.shake = Math.min(1.2, FX.shake + .6);
  },
  play(m, t, active) {
    if (rnd() < (active ? .5 : .12)) fxPart(m.x + rr(-.7, .7), m.y + rr(.6, 3), m.z + rr(-.7, .7), rr(-.3, .3), rr(.6, 1.8), rr(-.3, .3), rr(.6, 1.2), rr(.05, .08), 2.6, .9, .15, { drag: .3, wob: 1, rise: .3 });
  },
});
