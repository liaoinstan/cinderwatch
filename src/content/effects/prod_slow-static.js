registerProductEffect({
  id: 'slow-static', name: '减速电弧', kind: 'field',
  play(p) {
    if (rnd() >= .2) return;
    const a = rnd()*TAU, y = p.y+p.hitH, r = p.rad*1.4;
    fxBolt([p.x,y,p.z], [p.x+Math.cos(a)*r,y+rr(-.3,.4),p.z+Math.sin(a)*r], .08,[.4,.65,1.3],.028);
  },
});
