registerEffect({
  id: 'level-up', name: '升级 · 金色光锥', kind: 'attached',
  play(owner) { attachFX(owner, .92, 4.6, this.draw); },
  draw(p, age, scale) {
    const rise = Math.min(1, age/.23), ease = 1-(1-rise)**2;
    const fade = Math.min(1, age/.08) * (1-smooth(.35,1,age));
    const y = p.y+.08, base = (.68+.22*ease)*scale;
    // Camera-facing tapered ribbon, not a cone mesh or a dynamic light.
    FX.segs.push(p.x,y,p.z,base, p.x,y+(2.1+2.3*ease)*scale,p.z,.025*scale, 2.4,1.55,.32,.86*fade);
    const ring = (1.85+.45*ease)*scale;
    FX.add.push(p.x,y,p.z,ring,ring,0,0,2.4,1.65,.32,.85*fade,4,0,.32+.58*age,1);
  },
});
