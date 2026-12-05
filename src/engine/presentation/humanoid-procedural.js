// Optional sword mount corrects only an opted-in blade, never clubs, staves or torches.
const proceduralPose = {};
function drawProceduralHumanoid(kit, sp, e, style, swordMount) {
  const s = e.scale || 1, mv = e.mv, ph = e.ph, fl = e.flash || 0, tint = e.tint || null, fz = style.hit ? 0 : e.flinch || 0;
  style.pose(proceduralPose,sp,e,style,swordMount);
  const {sw,cw,twist,lean,lunge,bob,shR,elR,bladeA,shL,elL,rzR,rzL}=proceduralPose;
  const M0 = xf(_M[0], null, e.x, e.y, e.z, 0, e.yaw, 0, s, s, s);
  const M1 = xf(_M[1], M0, 0, sp.hip + bob, lunge - fz * .06, lean * .4 - fz * .18, twist * .5, (style.shamble ? Math.sin(ph) * .05 * mv : 0));
  kit.pelvis.put(M1, fl, tint);
  const M2 = xf(_M[17], M1, 0, sp.pelvisH, 0, lean * .6 - fz * .4, twist, 0);
  // Keep the drum, club, spell, and footwork; apply the actual clip's local recoil
  // relative to its first key instead of replacing a specialist's entire pose.
  const reaction=style.hit && e.flinch>.001;
  if(reaction){sampleRigid(style.hit,.16+.84*(1-e.flinch),rigidLayer);addRecoilJoint(M2,style.hit,1,e.flinch);}
  kit.waist.put(M2,fl,tint); kit.torso.put(offsetJointY(_M[2],M2,kit.waistHeight),fl,tint);
  const M3 = xf(_M[3], M2, 0, sp.torsoH, 0, -lean * .6 - fz * .35 + (style.shamble ? Math.sin(ph * 2) * .05 : 0), -twist * .8, style.shamble ? Math.sin(ph) * .1 * mv : 0);
  if(reaction)addRecoilJoint(M3,style.hit,2,e.flinch);
  kit.head.put(M3, fl, tint);
  const M4 = xf(_M[4], M2, sp.shX, sp.shY, 0, shL + fz * .5, 0, rzL + fz * .3), M5 = xf(_M[5], M4, 0, -sp.uArm, 0, elL, 0, 0);
  kit.uArm.put(M4, fl, tint); kit.lArm.put(M5, fl, tint);
  const M6 = xf(_M[6], M2, -sp.shX, sp.shY, 0, shR + fz * .4, 0, rzR - fz * .3), M7 = xf(_M[7], M6, 0, -sp.uArm, 0, elR, 0, 0);
  kit.uArm.put(M6, fl, tint); kit.lArm.put(M7, fl, tint);
  RIGOUT.handR.set(0, -sp.lArm, 0).applyMatrix4(M7); RIGOUT.handL.set(0, -sp.lArm, 0).applyMatrix4(M5);
  const I = KIT.item, psiR = shR + elR + fz * .4, psiL = shL + elL + fz * .5;
  if (e.weapon) { const M8 = xf(_M[8], M7, 0, -sp.lArm, 0, bladeA - psiR, swordMount ? HPI : 0, 0, e.wScale || 1, e.wScale || 1, e.wScale || 1); e.weapon.put(M8, fl, null); RIGOUT.tip.set(0, swordMount ? swordMount.tip : .6, 0).applyMatrix4(M8); }
  if (e.shield) { const M9 = xf(_M[9], M5, .04, -sp.lArm * .6, .06, -psiL + .05, .25, 0); e.shield.put(M9, fl, e.shieldTint || null); }
  if (e.torch) { const M9 = xf(_M[9], M5, 0, -sp.lArm, 0, .25 - psiL, 0, 0); I.torch.put(M9, 0, null); RIGOUT.torch.set(0, .46, 0).applyMatrix4(M9); }
  if (e.bow) { const M9 = xf(_M[9], M5, 0, -sp.lArm, 0, HPI, 0, 0); I.bow.put(M9, fl, null); }
  putTorsoGear(e,M2,M3,fl);
  const kL = Math.max(0, cw) * 1.0 * mv, kR = Math.max(0, -cw) * 1.0 * mv;
  const M10 = xf(_M[10], M1, sp.hipX, 0, 0, -sw - kL * .25, 0, 0), M11 = xf(_M[11], M10, 0, -sp.uLeg, 0, kL, 0, 0);
  const M12 = xf(_M[12], M1, -sp.hipX, 0, 0, sw - kR * .25, 0, 0), M13 = xf(_M[13], M12, 0, -sp.uLeg, 0, kR, 0, 0);
  kit.uLeg.put(M10, fl, tint); kit.lLeg.put(M11, fl, tint); kit.uLeg.put(M12, fl, tint); kit.lLeg.put(M13, fl, tint);
  kit.boot.put(offsetJointY(_M[15],M11,-sp.lLeg),fl,tint); kit.boot.put(offsetJointY(_M[16],M13,-sp.lLeg),fl,tint);
  return M3;
}


const _recoilBase=new THREE.Quaternion(),_recoilDelta=new THREE.Quaternion();
function addRecoilJoint(m,clip,joint,w){
  const i=3+4*joint;
  _recoilDelta.fromArray(rigidLayer,i).normalize().premultiply(_recoilBase.fromArray(clip.frames,i).normalize().invert());
  _recoilBase.identity().slerp(_recoilDelta,w);m.multiply(_rm.makeRotationFromQuaternion(_recoilBase));
}
