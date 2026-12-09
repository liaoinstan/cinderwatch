registerProductEffect({
  id: 'ghost-phase', name: '幽灵 · 虚化', kind: 'state',
  block(m) {
    if (rnd() < .5) fxTimed(0, m.x + rr(-.2, .2), m.y + m.hitH + rr(-.2, .3), m.z + rr(-.2, .2), .5, .5, .5, .9, 1.8, .7, .18);
  },
  play(m, t, active) {
    const sc = m.scale, a = active ? .5 + .2 * Math.sin(t * 23) : .16;
    FX.add.push(m.x, m.y + .75 * sc, m.z, 2.3 * sc, 2.6 * sc, 0, 0, .25, .55, 1.2, a, 2, 0, 0, 0);
    if (active && rnd() < .3) fxPart(m.x + rr(-.25, .25), m.y + rr(.1, 1.3), m.z + rr(-.25, .25), 0, rr(.3, .9), 0, rr(.3, .6), .05, .5, 1.0, 2.0, { drag: .5 });
  },
});
