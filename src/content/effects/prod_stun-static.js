registerProductEffect({
  id: 'stun-static', name: '瘫痪电场', kind: 'field',
  start(p) { fxTimed(5,p.x,p.y+2,p.z,3,3,.6,1.2,2.4,.9,.3); },
  play(p, dt, strength = 1) {
    const {x,y,z} = p;
    FX.add.push(x,y+1.7,z,4.2,5.6,0,0,.2,.5,1.2,.3*strength,2,0,0,0);
    if (rnd()<dt*5) {
      const a=rnd()*TAU, h=y+rr(.6,3);
      fxBolt([x+Math.cos(a)*.8,h,z+Math.sin(a)*.8], [x+Math.cos(a+1.2)*.8,h+rr(-.5,.5),z+Math.sin(a+1.2)*.8], .12,[.5,.85,1.5],.03);
    }
    if (rnd()<dt*18) fxPart(x+rr(-.7,.7),y+rr(.4,3.2),z+rr(-.7,.7),0,rr(-.5,.1),0,rr(.4,.9),rr(.05,.08),.6,1.1,2,{drag:.5});
  },
});
