registerProductEffect({
  id: 'bomber-fire', name: '爆破兵火焰', kind: 'emitter',
  play(p, on = 1, size = .3) {
    return addFlame({x:p.x, y:p.y, z:p.z, size, on, embers:.7, glow:.7});
  },
});
