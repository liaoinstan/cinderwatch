registerEffect({
  id: 'charge-static', name: '水晶蓄电', kind: 'field',
  play(p, dt, charge = 1, pulse = 1) {
    const {x,y,z} = p;
    FX.add.push(x,y,z,1.5+charge,1.5+charge,0,0,.25,.55,1,(.1+.22*charge)*pulse,2,0,0,0);
    if (charge>.5 && rnd()<dt*14*charge) {
      const a=rnd()*TAU;
      fxBolt([x,y,z], [x+Math.cos(a)*.7,y+rr(-.5,.5),z+Math.sin(a)*.7], .1,[.45,.7,1.4],.035);
    }
  },
});
