registerProductEffect({
  id: 'soul-bolt', name: '维尔 · 魂火弹', kind: 'projectile',
  flight(b, dt, dx, dy, dz, dist) {
    const trail=Math.min(.72,dist)/(dist || 1);
    FX.segs.push(b.x,b.y,b.z,.085,b.x-dx*trail,b.y-dy*trail,b.z-dz*trail,0,.35,1.9,1.25,.85);
    FX.add.push(b.x,b.y,b.z,.32,.32,0,0,1.2,3.4,2.15,1,0,0,0,0);
    FX.add.push(b.x,b.y,b.z,.78,.78,0,0,.28,.95,.75,.38,2,0,0,0);
  },
  play(b) { fxTimed(2,b.x,b.y,b.z,.8,.8,.4,1.8,1.2,.8,.14); },
});
