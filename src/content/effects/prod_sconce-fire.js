registerProductEffect({
  id: 'sconce-fire', name: '城镇壁火', kind: 'emitter',
  play(p, on = 1, size = .42) {
    return addFlame({x:p.x, y:p.y, z:p.z, size, on, embers:.5, glow:.8});
  },
  // Title shot: two batch entries only, no persistent emitters or particle simulation.
  drawLite(p) {
    const {x,y,z,size} = p;
    FX.add.push(x,y,z,size,size*1.55,0,1,3.3,3.3,3.3,1,1,x,0,0);
    FX.add.push(x,y+.12,z,size*3.7,size*3.7,0,0,1,.5,.16,.18,2,0,0,0);
  },
});
