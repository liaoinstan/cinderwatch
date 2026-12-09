registerProductEffect({
  id: 'tower-fire', name: '塔上火盆', kind: 'emitter',
  play(p, on = 1, size = .6) {
    return addFlame({x:p.x, y:p.y, z:p.z, size, on, layers:size>.7 ? 2 : 1});
  },
});
