registerProductEffect({
  id: 'monster-summon', name: '怪物召唤 · 施法与出场', kind: 'summon',
  play(q) {
    fxTimed(4, q.x, q.y + .08, q.z, 1.8, 1.8, .4, 1.6, .7, .6, .5, { ground: true });
    fxDust(q.x, q.y + .1, q.z, 4, .6, { a: .4, c: [.2, .34, .24] });
  },
  caster(m, strength, color = this.color) {
    const size = 3.2 * strength * m.scale;
    FX.add.push(m.x,m.y+m.hitH*1.6,m.z,size,size,0,0,color[0],color[1],color[2],.28*strength,2,0,0,0);
  },
  color: [.4,1.6,.6],
});
