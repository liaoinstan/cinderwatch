registerProductEffect({
  id: 'ember-vent', name: '余烬地热口', kind: 'emitter',
  play(p, on = 1, size = .5) {
    return addFlame({x:p.x, y:p.y, z:p.z, size, on, layers:0, smoke:1.3, embers:1.1, glow:.55});
  },
});
