registerProductEffect({
  id: 'rally-glow', name: '烽火领卫 · 鼓舞红光', kind: 'field',
  color: [1.5,.08,.055,.26],
  play(f, dt, strength, glow = this.color) {
    const k = f.scale ?? 1;
    FX.add.push(f.x,f.y+.65*k,f.z,1.7*k,2.05*k,0,0,glow[0],glow[1],glow[2],glow[3],2,0,0,0);
  },
});
