registerProductEffect({
  id: 'bombard-shot', name: '重炮塔 · 开炮', kind: 'projectile',
  model: 'shell', aimAt: 'ground',
  launch(mz, dx, dz) {
    lightFlash(mz.x, mz.y + .2, mz.z, 0xffc880, 420, .16, 15);
    fxTimed(5, mz.x + dx * .2, mz.y + .1, mz.z + dz * .2, 1.9, 1.9, 4, 3, 1.6, 1, .1); fxTimed(3, mz.x + dx * .3, mz.y + .12, mz.z + dz * .3, .9, .9, 4, 3.2, 2.2, 1, .2, { grow: .8 });
    for (let i = 0; i < 6; i++) fxSmoke(mz.x + dx * .3, mz.y + .1, mz.z + dz * .3, dx * rr(1, 3.4) + rr(-.5, .5), rr(.3, 1.2), dz * rr(1, 3.4) + rr(-.5, .5), rr(1.2, 2.4), rr(.35, .6), .9, .3, .29, .28, .5, { drag: 2.2, rise: .2 });
    fxSparks(mz.x + dx * .2, mz.y, mz.z + dz * .2, 8, 5, 3, 1.8, .6, { lo: 0, hi: .6 });
    FX.shake = Math.min(1, FX.shake + .12);
  },
  vent(mz) {
    fxSmoke(mz.x, mz.y, mz.z, rr(-.1, .1), rr(.3, .6), rr(-.1, .1), 1.2, .18, .35, .3, .3, .3, .22, { drag: 1 });
  },
  flight(s, dt) {
    FX.add.push(s.x, s.y + .1, s.z, .3, .3, 0, 0, 3.2, 1.5, .3, 1, 0, 0, 0, 0);
    s.sm += dt * 30; while (s.sm > 1) { s.sm -= 1; fxSmoke(s.x, s.y, s.z, rr(-.1, .1), rr(0, .2), rr(-.1, .1), rr(.5, .9), .16, .3, .26, .25, .25, .32, { drag: 1 }); if (rnd() < .5) fxPart(s.x, s.y, s.z, rr(-.5, .5), rr(-.2, .5), rr(-.5, .5), .4, .05, 2.5, 1.1, .2, { grav: 2 }); }
  },
  play(s) {
    EFFECTS['explosion'].play(s, s.splash / 1.7);
    FX.decals.add(FX.groundAt, s.x, s.z, s.splash * 1.2, .016, .013, .011, .85, 45);
  },
  // After damage: keep debris random draws in the same order as the battle simulation.
  aftermath({x,y,z}, batch = KIT.rubble, pool = DEB) {
    for (let i = 0; i < 5; i++) {
      _rm.compose(_rv.set(x+rr(-.3,.3),y+.2,z+rr(-.3,.3)),_rq.set(rr(-1,1),rr(-1,1),rr(-1,1),1).normalize(),_rs.set(.6,.6,.6));
      addDebris(batch,_rm,[.5,.45,.4],rr(-3,3),rr(3,6),rr(-3,3),rr(4,10),rr(1.6,2.6),undefined,pool);
    }
  },
});
