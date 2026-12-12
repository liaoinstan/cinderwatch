// Rigid-part motion: sample shared baked joints, never allocate a skeleton/mixer per actor.
// Frame layout: hip xyz, then xyzw for pelvis, chest, head, left/right upper/lower
// arms, left/right upper/lower legs, right-hand grip. All are target-local poses.
// Standard layout adds waist and both ankles. No per-unit mixers or live retargeting.
const RIG_FRAME = 63, rigidPose = new Float32Array(63), rigidLayer = new Float32Array(63);
function rigidClip(seconds, encoded, stride = RIG_FRAME) {
  const bytes = atob(encoded), frames = new Float32Array(bytes.length / 2);
  for (let i=0; i<frames.length; i++) {
    const word = bytes.charCodeAt(2*i) | bytes.charCodeAt(2*i+1)<<8;
    frames[i] = (word<<16>>16) / 32767;
  }
  if (stride !== RIG_FRAME || frames.length % stride || frames.length < stride*2) throw Error("Invalid rigid clip layout");
  return { frames, last: frames.length / stride - 1, seconds, stride };
}
function sampleRigid(clip, phase, out) {
  const pos = sat(phase) * clip.last, frame = Math.min(Math.floor(pos), clip.last-1);
  const f = clip.frames, stride = clip.stride, k = frame * stride, t = pos-frame;
  // The exporter puts adjacent key rotations in the same quaternion hemisphere.
  for (let i=0; i<stride; i++) out[i] = lerp(f[k+i], f[k+stride+i], t);
}
function layerRigid(clip, phase, w, upperOnly = false) {
  if (w >= 1 && !upperOnly) { sampleRigid(clip, phase, rigidPose); return; }
  if(w>=1 && upperOnly){
    const pos=sat(phase)*clip.last, i=Math.min(pos|0,clip.last-1), k=i*RIG_FRAME,t=pos-i,f=clip.frames;
    // Only upper-body tracks (chest..forearms, grip and waist). No leg reads or sign/blend pass.
    for(let j=7;j<31;j++) rigidPose[j]=lerp(f[k+j],f[k+j+RIG_FRAME],t);
    for(let j=47;j<55;j++) rigidPose[j]=lerp(f[k+j],f[k+j+RIG_FRAME],t);
    return;
  }
  sampleRigid(clip, phase, rigidLayer);
  const a = rigidPose, b = rigidLayer;
  if (!upperOnly) for (let i=0; i<3; i++) a[i] = lerp(a[i], b[i], w);
  for (let i=3; i<clip.stride; i+=4) {
    // Chest recoil on the articulated rig must not replace its supporting leg.
    // Keep hip, thigh/shin pairs and ankle tracks; blend waist, chest, arms and grip.
    if (upperOnly && (i===3 || (i>=31 && i<47) || i>=55)) continue;
    const v = a[i]*b[i]+a[i+1]*b[i+1]+a[i+2]*b[i+2]+a[i+3]*b[i+3] < 0 ? -w : w;
    for (let k=i; k<i+4; k++) a[k] = (1-w)*a[k] + v*b[k];
  }
}
function rigidJoint(slot, joint, parent, x, y, z) {
  _rq.fromArray(rigidPose, 3 + 4*joint).normalize(); _rm.compose(_rv.set(x,y,z), _rq, _rs.set(1,1,1));
  return _M[slot].multiplyMatrices(parent, _rm);
}
// Cheap translation along a parent axis; also used for rigid procedural follower joints.
function offsetJointY(out, parent, y) {
  out.copy(parent); const m=out.elements;
  m[12]+=m[4]*y; m[13]+=m[5]*y; m[14]+=m[6]*y; return out;
}
function putTorsoGear(e,M2,M3,fl) {
  const I=KIT.item;
  if (e.helm) I.helm.put(M3, fl, null);
  if (e.plate) I.plate.put(M2, fl, null);
  if (e.hood) I.hood.put(M3, fl, null); if (e.robe) I.robe.put(M2, fl, null); if (e.drum) I.drum.put(M2, fl, null); if (e.standard) I.standard.put(M2, 0, null);
  if (e.keg) I.keg.put(M2, fl, null); if (e.wraps) { I.wraps.put(M2, fl, null); I.wrapHead.put(M3, fl, null); } if (e.crown) I.crown.put(M3, fl, null);
}

// Show the contact frame only on discharge. A very short cast compresses the lift;
// a long one loops the charge pose rather than stretching a completed strike.
function sampleCastWindup(e,clips) {
  const duration=e.casting.castTime/e.stats.castSpeed, elapsed=e.castProgress*duration;
  const lift=Math.min(clips.enter.seconds,duration*.48), lead=Math.min(.11,duration*.16);
  if (elapsed<lift) { sampleRigid(clips.enter,elapsed/lift,rigidPose); return; }
  const loop=(elapsed-lift)/clips.hold.seconds;
  sampleRigid(clips.hold,loop-Math.floor(loop),rigidPose);
  if (lead>0 && duration-elapsed<lead) {
    const u=sat(1-(duration-elapsed)/lead);
    layerRigid(clips.release,u*clips.contact,Math.min(1,u*3));
  }
}
function sampleCasterPose(e,set,clips) {
  const age=SH.uTime.value-(e.castReleasedAt ?? -Infinity), following=age>=0 && age<clips.followTime;
  if (!e.casting && !following) return false;
  if (e.casting) sampleCastWindup(e,clips);
  if (following) {
    const u=age/clips.followTime;
    // A zero-CD next cast starts on schedule. Blend out the old follow-through
    // over its new windup, never turn a presentation tail into a gameplay lock.
    const weight=1-sat(Math.max((u-.70)/.30,e.casting ? e.castProgress*3 : 0));
    if (weight<1 && !e.casting) {
      const t=(SH.uTime.value+(e.lseed ?? e.slot ?? 0))/set.idle.seconds; sampleRigid(set.idle,t-Math.floor(t),rigidPose);
    }
    if (weight>0) layerRigid(clips.release,lerp(clips.contact,1,u),weight);
  }
  if (e.flinch>.001 && set.hit) {
    // Recoil still reads during charging, but cannot displace the baked emitter at contact.
    const toBeat=e.casting ? sat((1-e.castProgress)*12) : 1, fromBeat=following ? sat(age/.08) : 1;
    recoilRigid(set.hit,e.flinch,.55*Math.min(toBeat,fromBeat));
  }
  return true;
}
function rigHumanoid(kit,sp,e,swordMount=null) {
  // Missing active channels use the original procedural performance on the same kit.
  // Only require locomotion clips while blending locomotion into/out of the strike.
  const profile=e.def.motion, set=(e.bow && profile.bowStance) || (e.torch && profile.torch) || profile;
  if (set.castMotion && sampleCasterPose(e,set,set.castMotion)) return submitHumanoidPose(kit,sp,e,set.tip);
  if (set.spell && e.cast>0) {
    sampleRigid(set.spell,1-e.cast,rigidPose); if(e.flinch>.001) recoilRigid(set.hit,e.flinch,.85);
    return submitHumanoidPose(kit,sp,e,set.tip);
  }
  const mv=e.mv||0, atk=set.shot?-1:e.atk, base=!(atk>=.14 && atk<.80);
  if ((base && ((mv<.999 && !set.idle) || (mv>.001 && !set.walk))) ||
      (atk>=0 && !set.attack) || (e.flinch>.001 && !set.hit))
    return drawProceduralHumanoid(kit,sp,e,set,swordMount);
  return drawSampledHumanoid(kit,sp,e,set,swordMount?.tip || set.tip || .7);
}
function drawSampledHumanoid(kit, sp, e, set, tipHeight) {
  const mv = sat(e.mv || 0), phase = (e.ph || 0) / TAU, atk = set.shot ? -1 : e.atk, hit = sat(e.flinch || 0);
  const walk=(set.walks && e.walkClip) || set.walk;
  const swing = atk >= 0 ? Math.min(1, atk/.14, (1-atk)/.20) : 0;
  if (swing < 1) {
    // ph is distance-driven during battle. Idle must still breathe when ph stops.
    if (mv < .999) {
      const t = (SH.uTime.value + (e.lseed ?? e.slot ?? 0)) / set.idle.seconds;
      sampleRigid(set.idle, t - Math.floor(t), rigidPose);
      if (mv > .001) layerRigid(walk, phase-Math.floor(phase), mv);
    } else sampleRigid(walk, phase-Math.floor(phase), rigidPose);
  }
  if (swing > 0) {
    const beat = e.visualContact ?? .5;
    const t = atk < beat ? set.contact * atk / beat : set.contact + (1-set.contact)*(atk-beat)/(1-beat);
    layerRigid(set.attack, t, swing);
  }
  if (set.shot) {
    const t=e.release>0 ? .68+.32*(1-e.release) : .68*sat(e.draw||0);
    layerRigid(set.shot,t,1,true); aimBowPose(e.pitch||0);
  }
  // Start on the authored recoil, then return to the current stride/swing without touching damage timing.
  if (hit > .001) recoilRigid(set.hit,hit,swing>0 ? .55 : .88);
  return submitHumanoidPose(kit,sp,e,tipHeight);
}
function recoilRigid(clip,hit,strength){layerRigid(clip,.16+.84*(1-hit),hit*strength,true);}
function rigFallenHumanoid(kit,sp,e){sampleRigid(e.fallClip,sat(e.fallPhase),rigidPose);return submitHumanoidPose(kit,sp,e,.7);}
const _bowAxis=new THREE.Vector3(1,0,0),_upString=new THREE.Vector3(0,1,0),_bowDir=new THREE.Vector3(),_bowEnd=new THREE.Vector3(),_nock=new THREE.Vector3();
function aimBowPose(pitch){if(!pitch)return;_rq.fromArray(rigidPose,51).premultiply(_bowRot.setFromAxisAngle(_bowAxis,-pitch)).toArray(rigidPose,51);}
const _bowRot=new THREE.Quaternion();
function bowSegment(batch,a,b,s){
  _bowDir.subVectors(b,a);const len=_bowDir.length();if(len<.00001)return;
  _rq.setFromUnitVectors(_upString,_bowDir.multiplyScalar(1/len));_rv.addVectors(a,b).multiplyScalar(.5);
  batch.put(_M[19].compose(_rv,_rq,_rs.set(s,len,s)));
}
function submitBow(e,root){
  const bow=KIT.item.bow,s=e.scale||1,m=xf(_M[9],root,0,0,0,-(e.pitch||0),0,0);m.setPosition(RIGOUT.handL);
  if((RIG_CAPTURE && !RIG_CAPTURE.preservePose) || !(e.draw>.012) || e.release>0){bow.put(m,e.flash||0);return;}
  bow.stave.put(m,e.flash||0);_nock.copy(RIGOUT.handR);
  bowSegment(bow.string,_bowEnd.set(0,.36,-.12).applyMatrix4(m),_nock,s);
  bowSegment(bow.string,_bowEnd.set(0,-.36,-.12).applyMatrix4(m),_nock,s);
  // Same +Z yaw and pitch as the shot. The held arrow disappears on the release event.
  _bowDir.set(0,0,.22).applyMatrix4(m).sub(RIGOUT.handL).add(_nock);m.setPosition(_bowDir);(e.nockedArrow || KIT.arrow).put(m);
}
// Submit the already sampled shared pose; clip/state selection is a caller concern.
function submitHumanoidPose(kit,sp,e,tipHeight) {
  const s = e.scale || 1, fl = e.flash || 0, tint = e.tint || null;
  const root = xf(_M[0], null, e.x,e.y,e.z, 0,e.yaw,0, s,s,s);
  const hips = rigidJoint(1,0,root, rigidPose[0],sp.hip+rigidPose[1],rigidPose[2]);
  const seam=kit.waistHeight, trunk=rigidJoint(14,12,hips,0,sp.pelvisH,0);
  kit.waist.put(trunk,fl,tint);
  const chest=rigidJoint(2,1,trunk,0,seam,0), head=rigidJoint(3,2,chest,0,sp.torsoH-seam,0);
  offsetJointY(RIGOUT.torsoM,chest,-seam);
  kit.pelvis.put(hips,fl,tint); kit.torso.put(chest,fl,tint); kit.head.put(head,fl,tint);
  const la = rigidJoint(4,3,chest, sp.shX,sp.shY-seam,0), lf = rigidJoint(5,4,la, 0,-sp.uArm,0);
  const ra = rigidJoint(6,5,chest, -sp.shX,sp.shY-seam,0), rf = rigidJoint(7,6,ra, 0,-sp.uArm,0);
  kit.uArm.put(la,fl,tint); kit.lArm.put(lf,fl,tint); kit.uArm.put(ra,fl,tint); kit.lArm.put(rf,fl,tint);
  const ll = rigidJoint(10,7,hips, sp.hipX,0,0), rl = rigidJoint(12,9,hips, -sp.hipX,0,0);
  kit.uLeg.put(ll,fl,tint); kit.lLeg.put(rigidJoint(11,8,ll,0,-sp.uLeg,0),fl,tint);
  kit.uLeg.put(rl,fl,tint); kit.lLeg.put(rigidJoint(13,10,rl,0,-sp.uLeg,0),fl,tint);
  kit.boot.put(rigidJoint(15,13,_M[11],0,-sp.lLeg,0),fl,tint);
  kit.boot.put(rigidJoint(16,14,_M[13],0,-sp.lLeg,0),fl,tint);
  const grip = rigidJoint(8,11,rf, 0,-sp.lArm,0);
  RIGOUT.handR.setFromMatrixPosition(grip);
  if (e.weapon) {
    const ws=e.wScale || 1; if (ws!==1) grip.scale(_rs.setScalar(ws));
    e.weapon.put(grip,fl); RIGOUT.tip.set(0,tipHeight,0).applyMatrix4(grip);
  } else RIGOUT.tip.copy(RIGOUT.handR);

  RIGOUT.handL.set(0,-sp.lArm,0).applyMatrix4(lf);
  if (e.shield) {
    // Shield face follows the guard's chest, but its handle stays in the left fist.
    const m = xf(_M[9], chest, 0,0,0, -.08,.25,.04);
    _rv.set(.025,-sp.lArm*.9,.065).applyMatrix4(lf); m.setPosition(_rv); e.shield.put(m,fl,e.shieldTint || null);
  }
  if (e.torch) {
    // Keep the flame upright even while the torso recoils; the handle stays in the fist.
    const torch=xf(_M[9],root,0,0,0,.20,0,.08); torch.setPosition(RIGOUT.handL);
    KIT.item.torch.put(torch,0); RIGOUT.torch.set(0,.46,0).applyMatrix4(torch);
  }
  if(e.bow) submitBow(e,root);
  putTorsoGear(e,RIGOUT.torsoM,head,fl);
  return head;
}
