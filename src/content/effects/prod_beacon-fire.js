registerProductEffect({
  id: 'beacon-fire', name: '烽火台旺火', kind: 'emitter',
  play(p, on = 1) {
    return addFlame({ x:p.x, y:p.y-.12, z:p.z, size:2.3, layers:3, embers:2.6, glow:1.1, smoke:5, on });
  },
  setStrength(f, level, gutter) {
    f.size = 2.35 * (.42 + .58 * level) * (1 - .32 * gutter);
    f.embers = 1 + 2 * level + 6 * gutter;
  },
});
