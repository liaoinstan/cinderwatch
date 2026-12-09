registerProductEffect({
  id: 'skeleton-rise', name: '维尔 · 骷髅出场', kind: 'summon',
  play(f) {
    fxTimed(4,f.x,f.y+.055,f.z,1.3,1.3,.4,1.7,1.15,.65,.46,{ground:true});
    fxSparks(f.x,f.y+.12,f.z,5,1.2,.55,1.9,1.25,{grav:1.4,size:.06});
  },
  forming(f, phase) { drawAssembly(f, phase); },
});
