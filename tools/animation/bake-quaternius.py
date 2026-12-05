"""Quaternius UAL1 humanoid motion library. See README.md for the pinned CC0 source."""
import argparse
from pathlib import Path

import numpy as np
from bake import ROOT, PARENTS, Rot, Source, cutting_grip, edge_first, mix, pack_pose, retarget


class Quaternius(Source):
    sha256 = '69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997'
    joints = {'hips': 'pelvis', 'chest': 'spine_03', 'head': 'Head', 'waist': 'spine_01', 'handslot.r': 'hand_r'}
    for side in ('l', 'r'):
        for target, source in [('upperarm','upperarm'), ('lowerarm','lowerarm'), ('wrist','hand'),
                               ('upperleg','thigh'), ('lowerleg','calf'), ('foot','foot')]:
            joints[target+'.'+side] = source+'_'+side

    contacts = {'Sword_Attack': .28}

    def __init__(self, path):
        super().__init__(path)
        # UAL has a hand joint rather than a dedicated sword socket. Calibrate its grip in idle.
        _, idle = self.frames('Idle_Loop')
        self.grip_basis = idle['handslot.r'][0][0].inv() * Rot.from_euler('XYZ', [.23, np.pi/2, .13])
        self.attack_grip = self.grip_basis


def unit(v):
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def redirect(rotation, direction):
    # Swing the original limb towards the solved joint without losing its twist.
    a = rotation.apply([0,-1,0]); b = unit(direction)
    return Rot.from_quat(np.column_stack([np.cross(a,b), 1+(a*b).sum(axis=1)])) * rotation


def plant_attack_stance(rot, hip, targets, feet, hip_height):
    # The strike starts in a planted stance, then the sword source switches the leading leg
    # in a long step. Keep those initial contacts, not the rootless step itself.
    for i,(pos,foot) in enumerate(zip(targets,feet)):
        pos[:] = pos[0]; feet[i] = foot[0]
        for j in (7+2*i,8+2*i): rot[j] = rot[j][0]  # no twist from the discarded step
    rot[0] = mix(Rot.identity(), rot[0], .48)
    drive = rot[0].apply([0,0,1])[:,0]  # transfer weight to the forward (left) foot as the hips turn
    hip[:,0] = .055*drive; hip[:,2] = -.04 + .10*drive
    hip[:,1] = hip_height-.025 + .18*(hip[:,1]-hip_height)

    # Keep the authored shoulder/elbow arc, but take the deep lunge out of the torso.
    upright = mix(Rot.identity(), rot[1], .62) * rot[1].inv()
    for j in (1,2,3,4): rot[j] = upright * rot[j]
    rot[12] = mix(Rot.identity(),rot[12],.62)


def articulated(src, name, action, body="foot", style="guard"):
    seconds, world, rest, rot, hip = retarget(src,name,style in ("guard","march"),
                                               action if name != "Punch_Cross" else "unarmed",
                                               sword=style not in ("shamble","unarmed"))
    if name == 'Sword_Attack':
        # No sword socket in UAL. Cock the blade in the palm for the diagonal cut:
        # local +Y (tip) points mostly along hand_r +Z, slightly towards -X.
        # Keep the original high guard on the wind-up and when returning to idle.
        slot, hand = world['handslot.r']; phase = np.linspace(0, 1, len(hand))
        mount = Rot.from_euler('YX', [-26, 81], degrees=True)
        sweep = cutting_grip(slot, hand, mount, round((len(hand)-1)*src.contacts[name]))
        w = np.clip(np.minimum((phase-.12)/.09, (.50-phase)/.14), 0, 1)
        w = w*w*(3-2*w)
        rot[11] = mix(rot[11], sweep, w)
        # Bank the whole sword-arm arc about the facing axis (+Z), not just the
        # wrist. This lifts the crossing/follow-through without turning the tip away.
        bank = Rot.from_euler('Z', 29*w, degrees=True)
        for j in (5,6,11): rot[j] = bank * rot[j]
    # Target anatomy and actual sole extents, scale 1 (SPEC.foot / SPEC.skel).
    if body == 'foot': h,hx,u,l,heel,toe,half,bottom_y = .59,.09,.29,.29,-.055,.145,.055,-.035
    else: h,hx,u,l,heel,toe,half,bottom_y = .6,.085,.29,.30,-.045,.145,.045,-.020
    sole = [(x,bottom_y,z) for x in (-half,half) for z in (heel,toe)]
    if style in ('shamble','patrol'):
        # Same source joints, different intent. The mummy reaches forward while
        # the sword carrier reaches only with its free arm. Low swing clearance comes from the foot targets.
        for j in (3,4,5,6):
            if style == 'shamble' or j in (3,4):
                side = 1 if j in (3,4) else -1
                arm = rot[1] * Rot.from_euler('XYZ',[-1.12 if j%2 else -1.42,0,side*.15])
                rot[j] = mix(arm,rot[j],.18 if style=='shamble' else .65)
    ratios = [np.linalg.norm(rest[a][1]-rest[b][1]) for a,b in
              [('upperleg.l','lowerleg.l'), ('lowerleg.l','foot.l')]]
    scale = (u+l)/sum(ratios)
    waist = world['waist'][0] * rest['waist'][0].inv()
    rot.append(waist)
    feet, targets = [], []
    for side in ('l','r'):
        foot = 'foot.'+side; r = world[foot][0] * rest[foot][0].inv()
        # Retain actual contact timing and foot roll. Account for the ankle height
        # and for the short, rigid game boot instead of copying the source shoe.
        def bottom(points):
            return np.min([r.apply(c)[:,1] for c in points], axis=0)
        source_sole = bottom([(x,-.104,z) for x in (-.055,.055) for z in (-.055,.16)])
        target_sole = bottom(sole)
        pos = world[foot][1].copy() * scale
        pos[:,1] = np.maximum(0,(world[foot][1][:,1]+source_sole-.008)*scale) * (.34 if style=='shamble' else 1) - target_sole
        feet.append(r); targets.append(pos)
    # The clip is in place. At least one boot supports these four (non-jump) clips.
    soles = [pos[:,1]+np.min([r.apply(c)[:,1] for c in sole],axis=0) for pos,r in zip(targets,feet)]
    ground = np.minimum(*soles)
    for pos in targets: pos[:,1] -= ground
    # One offline two-link solve per leg/key. No foot locking or IK pass per rendered actor.
    hip[:] = (world['hips'][1]-rest['hips'][1])*scale
    hip[:,1] += h
    if action == 'attack': plant_attack_stance(rot,hip,targets,feet,h)
    joints = [rot[0].apply([sign*hx,0,0]) for sign in (1,-1)]
    for pos, joint in zip(targets,joints):
        dxz = (pos-hip-joint)[:,[0,2]]; max_y = np.sqrt(np.maximum(0, (.998*(u+l))**2-(dxz*dxz).sum(axis=1)))
        hip[:,1] = np.minimum(hip[:,1], pos[:,1]+max_y-joint[:,1])
    for i,(pos,joint,r) in enumerate(zip(targets,joints,feet)):
        j = 7+2*i; delta = pos-hip-joint; dist = np.linalg.norm(delta,axis=1,keepdims=True); axis=unit(delta)
        assert dist.max() <= u+l+.0001
        bend = r.apply([0,0,1]) if action == 'attack' else rot[j].apply([0,-u,0])
        bend = unit(bend-axis*(bend*axis).sum(axis=1,keepdims=True))
        along = (u*u-l*l+dist*dist)/(2*dist)
        knee = axis*along + bend*np.sqrt(np.maximum(0,u*u-along*along))
        rot[j] = redirect(rot[j],knee); rot[j+1] = redirect(rot[j+1],delta-knee); rot.append(r)
        np.testing.assert_allclose(rot[j].apply([0,-u,0])+rot[j+1].apply([0,-l,0]),delta,atol=1e-6)
    if name=='Sword_Attack':
        # Measure the final retargeted wrist path, not the source mannequin's path.
        hand=hip+rot[0].apply([0,.11,0])+rot[12].apply([0,.145,0])+rot[1].apply([-.22,.26,0])+rot[5].apply([0,-.27,0])+rot[6].apply([0,-.28,0])
        rot[11]=edge_first(rot[11],hand)
    hip[:,1] -= h
    parents=list(PARENTS)+[0,8,10]; parents[1]=12  # waist -> chest; shins -> boots
    return seconds, pack_pose(rot,parents,hip)


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('glb', type=Path); args = parser.parse_args()
    src = Quaternius(args.glb)
    # Preview-only reference: keep the previous UAL locomotion on the SAME rig.
    # Waist follows the old chest; ankles follow the shins (no independent roll).
    lines = ['// Generated UAL1 locomotion reference (CC0); never shipped in the game.',
             'const PREVIEW_UAL_FOOT = {']
    for action,name in [('idle','Idle_Loop'),('walk','Walk_Loop')]:
        duration,_,_,r,hip = retarget(src,name,True,action)
        soles=[]
        for j,side in [(7,1),(9,-1)]:
            knee=r[0].apply([side*.09,0,0])+r[j].apply([0,-.29,0])
            for z in [-.05,.14]: soles.append((knee+r[j+1].apply([0,-.312,z]))[:,1])
        hip[:,1]=-np.min(soles,axis=0)-.59
        parents=list(PARENTS)+[0,8,10];parents[1]=12
        encoded=pack_pose([*r,r[1],r[8],r[10]],parents,hip)
        lines.append(f"  {action}: rigidClip({duration:.6f}, '{encoded}'),")
    (ROOT/'tools/map-preview/quaternius-foot.js').write_text('\n'.join(lines+['};','']),encoding='utf8')
    groups = {
        'clips-shield': ('SHIELD_MOTION','foot',[
            ('idle','Idle_Loop','idle','guard'), ('walk','Walk_Loop','walk','guard'),
            ('attack','Sword_Attack','attack','guard'), ('hit','Hit_Chest','hit','guard')]),
        'clips-undead': ('UNDEAD_CLIPS','skel',[
            ('guard','Idle_Loop','idle','guard'), ('march','Walk_Formal_Loop','walk','march'),
            ('slash','Sword_Attack','attack','guard'),
            ('reach','Idle_Loop','idle','shamble'), ('drag','Walk_Loop','walk','shamble'),
            ('strike','Punch_Cross','attack','unarmed')]),
    }
    for filename,(symbol,body,entries) in groups.items():
        lines = ['// Generated by tools/animation/bake-quaternius.py. Quaternius UAL1 Standard (CC0).',
                 'const '+symbol+' = {']
        for key,name,action,style in entries:
            duration,encoded = articulated(src,name,action,body,style)
            lines.append(f"  {key}: rigidClip({duration:.6f}, '{encoded}'), // {name}")
        (ROOT/f'src/content/animations/{filename}.js').write_text('\n'.join(lines+['};','']),encoding='utf8')

if __name__ == '__main__': main()
