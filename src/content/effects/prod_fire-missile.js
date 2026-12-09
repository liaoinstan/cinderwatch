registerProductEffect({
  id: 'fire-missile', name: '火焰飞弹 · 聚火、飞行与爆裂', kind: 'projectile',
  // Caster is anchored at the feet; origin is the same world-space socket used for release.
  charge(caster, dt, progress, origin) {
    const k=smooth(0,1,progress), s=caster.scale || 1, hand=(.26+.63*k)*s;
    const wash=(1.65+.55*k)*s, pool=(1.40+.65*k)*s;
    FX.add.push(caster.x,caster.y+.90*s,caster.z,wash,wash,0,0,1.85,.45,.08,.24+.36*k,2,0,0,0);
    FX.add.push(caster.x,caster.y+.055,caster.z,pool,-pool,0,0,2.20,.52,.06,.34+.36*k,2,0,0,1);
    FX.add.push(origin.x,origin.y-.10*s,origin.z,hand,hand*1.32,0,1,2.75,1.75,.70,.45+.50*k,1,2.3,0,0);
    FX.add.push(origin.x,origin.y,origin.z,hand*.66,hand*.66,0,0,3.7,1.85,.38,.65+.35*k,0,0,0,0);
  },
  flight(b, dt, dx, dy, dz, dist) {
    const {x,y,z}=b, inv=dist>1e-6 ? 1/dist : 0, nx=dx*inv, ny=dy*inv, nz=dz*inv;
    // Point the animated flame's tip backwards in screen space, even as a homing shot turns.
    const sy=Math.sin(CAM.yaw), cy=Math.cos(CAM.yaw);
    const rot=Math.atan2(nx*cy-nz*sy,(nx*sy+nz*cy)*Math.sin(CAM.elev)-ny*Math.cos(CAM.elev));
    FX.segs.push(x,y,z,.13,x-nx*1.08,y-ny*1.08,z-nz*1.08,0,2.5,.46,.045,.72);
    FX.add.push(x-nx*.36,y-ny*.36,z-nz*.36,1.04,1.04,rot,0,3.0,1.55,.52,.92,1,3.7,0,0);
    FX.add.push(x,y,z,.56,.56,0,0,4.1,2.1,.54,1,0,0,0,0);
    FX.add.push(x,y,z,1.15,1.15,0,0,2.3,.47,.055,.56,2,0,0,0);
    // One transient disc, never a decal or a light slot. Higher shots make wider, dimmer pools.
    const gy=FX.groundAt(x,z), alt=Math.max(0,y-gy), w=1.35+Math.min(alt,3)*.72;
    FX.add.push(x,gy+.065,z,w,-w,0,0,3.2,.83,.12,.95/(1+alt*.48),2,0,0,1);
  },
  play({x,y,z}) {
    if (!inView(x,y,z,3)) return;
    // A spell-sized impact at contact height, not the artillery blast's shake and long smoke.
    fxTimed(3,x,y,z,1.65,1.65,3.5,2.25,.95,1,.36,{grow:.85});
    fxTimed(5,x,y,z,2.1,2.1,3.1,1.50,.36,.85,.13);
    fxTimed(4,x,FX.groundAt(x,z)+.065,z,2.45,-2.45,2.6,.80,.14,.84,.32,{ground:true});
    fxSparks(x,y,z,8,4.3,3.2,1.25,.25,{size:.075,grav:6,life:.85});
  },
});
