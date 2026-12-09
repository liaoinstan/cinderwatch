registerProductEffect({
  id: 'hand-torch', name: '手持火焰', kind: 'emitter',
  play(p, on = 1, size = .36) {
    return addFlame({x:p.x, y:p.y, z:p.z, size, on, embers:.45, glow:.8});
  },
  drawLite(p, seed) {
    const {x,y,z} = p;
    FX.add.push(x,y,z,.34,.55,0,1,3.3,3.3,3.3,1,1,seed,0,0);
    FX.add.push(x,y+.09,z,1.1,1.1,0,0,1,.48,.15,.22,2,0,0,0);
  },
});
