registerEffect({
  id: 'chain-lightning', name: '连锁雷击', kind: 'arc',
  play(from, to, hop = 0) {
    fxBolt(from, to, Math.max(.06, .26-hop*.015), [.5,.78,1.6], Math.max(.02, .1-hop*.008));
    const [x,y,z] = to;
    fxSparks(x,y,z,5,3.5,1.2,2,4,{grav:3,size:.06});
    fxTimed(2,x,y,z,1.6,1.6,.5,.9,2,.7,.16);
  },
});
