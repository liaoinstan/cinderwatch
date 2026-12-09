registerProductEffect({
  id: 'war-drum', name: '战鼓骷髅 · 加速波纹', kind: 'area',
  play(m, radius) {
    fxTimed(4, m.x, m.y + .08, m.z, radius * 1.5, radius * 1.5, 1.4, .5, .2, .22, .5, { ground: true });
  },
});
