registerProductEffect({
  id: 'level-up', name: '升级 · 金色脉冲光柱', kind: 'attached',
  play(owner) { attachFX(owner, 1.20, 4.5, this.draw); },
  draw(p, age, scale) {
    const x=p.x, y=p.y+.08, z=p.z;
    const rx=Math.cos(CAM.yaw), rz=-Math.sin(CAM.yaw);
    // First a tall inner veil; a lower, wider front then opens around its base.
    for (let i=0; i<2; i++) {
      const u=(age-.29*i)/(i ? .71 : .84);
      if (u<=0 || u>=1) continue;
      const spread=u*(2-u), light=smooth(0,.14,u)*(1-smooth(.47,1,u));
      const radius=(i ? .58+.84*spread : .47+.45*spread)*scale;
      const h=(i ? .55+1.92*smooth(0,.52,u) : 1.26+3.37*smooth(0,.48,u))*scale;
      // The ring's mask peaks at .625 of its quad radius. Negative height faces it up.
      const diameter=3.2*radius;
      FX.add.push(x,y,z,diameter,-diameter,0,0,2.9,1.65,.28,.68*light,4,0,.25,1);
      if (i) pushLightColumn(x,y,z,radius,h,1.65,.76,.10,.32*light,7.4,u);
      else pushLightColumn(x,y,z,radius,h,1.65,1.02,.25,.33*light,2.1,u);
    }
    // One rising arrow on the near face. Three short ribbons keep it legible as the camera turns.
    const a=smooth(.07,.22,age)*(1-smooth(.69,.98,age));
    if (!a) return;
    const ax=x-rz*.50*scale, az=z+rx*.50*scale, tip=y+(1.40+2.38*smooth(.07,.91,age))*scale;
    const arm=.34*scale, shoulder=tip-.30*scale, w=.09*scale;
    FX.segs.push(ax,tip-.68*scale,az,w,ax,tip-.04*scale,az,w,2.15,1.22,.18,.58*a);
    FX.segs.push(ax-rx*arm,shoulder,az-rz*arm,w,ax,tip,az,w,2.15,1.22,.18,.58*a);
    FX.segs.push(ax+rx*arm,shoulder,az+rz*arm,w,ax,tip,az,w,2.15,1.22,.18,.58*a);
  },
});
