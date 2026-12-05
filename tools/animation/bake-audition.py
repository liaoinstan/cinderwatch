"""Bake only the motion audition shelf. Shipping profiles and battle timing are never edited."""
import argparse
import base64
import importlib
import json
from pathlib import Path

import numpy as np
from bake import PARENTS, ROOT, Rot, Source, edge_first, mix, pack_pose, retarget

ual = importlib.import_module('bake-quaternius')


class Library(Source):
    joints = {**ual.Quaternius.joints, 'root': 'root'}

    def __init__(self, path, version):
        self.sha256 = (ual.Quaternius.sha256 if version == 1 else
                       '0815dd05531cae9bc313fc9c0ba81330bc72f8e19ec45f73738e74ddc5796a43')
        super().__init__(path)
        _, bind = self.frames()
        self.grip_basis = bind['handslot.r'][0].inv() * Rot.from_euler('XYZ',[.23,np.pi/2,.13])


# id, UI category, label, package/source track, adaptation. Defaults use authored timing.
ROWS = [
 ('idle','待机','自然站立',1,'Idle_Loop',''), ('idle-sword','待机','持剑警戒',1,'Sword_Idle',''),
 ('idle-shield','待机','举盾守备',2,'Idle_Shield_Loop',''), ('idle-torch','待机','举火把',1,'Idle_Torch_Loop',''),
 ('idle-zombie','待机','僵尸待机',2,'Zombie_Idle_Loop',''),
 ('walk','移动','普通行走',1,'Walk_Loop',''), ('march','移动','列队行走',1,'Walk_Formal_Loop',''),
 ('jog','移动','慢跑',1,'Jog_Fwd_Loop',''), ('sprint','移动','疾跑',1,'Sprint_Loop',''),
 ('zombie-front','移动','僵尸向前',2,'Zombie_Walk_Fwd_Loop',''),
 ('zombie-left','移动','僵尸向左侧移',2,'Zombie_Walk_Fwd_Loop','left'),
 ('zombie-right','移动','僵尸向右侧移',2,'Zombie_Walk_Fwd_Loop','right'),
 ('shield-rush','冲锋','举盾冲锋',2,'Shield_Dash_RM',''), ('sword-rush','冲锋','持剑突进',2,'Sword_Dash_RM',''),
 ('cut','近战','单手剑斩',1,'Sword_Attack',''), ('combo','近战','持剑三连击',2,'Sword_Regular_Combo',''),
 ('parry','近战','持剑格挡',2,'Sword_Block',''), ('shield-bash','近战','盾击',2,'Shield_OneShot',''),
 ('jab','近战','刺拳',1,'Punch_Jab',''), ('cross','近战','后手直拳',1,'Punch_Cross',''),
 ('hook','近战','勾拳',2,'Melee_Hook',''), ('claw','近战','僵尸抓挠',2,'Zombie_Scratch',''),
 ('great-guard','双手大剑','双手持剑守势',1,'Sword_Idle','two-guard'),
 ('great-cleave','双手大剑','双手过顶重劈',1,'Sword_Attack','two-cut'),
 ('throw','射击与投掷','过肩投掷',2,'OverhandThrow',''),
 ('spell-in','施法','施法起手',1,'Spell_Simple_Enter',''), ('spell-hold','施法','持续蓄力',1,'Spell_Simple_Idle_Loop',''),
 ('spell-release','施法','法术释放',1,'Spell_Simple_Shoot',''), ('spell-out','施法','施法收势',1,'Spell_Simple_Exit',''),
 ('hit-head','受击','头部受击',1,'Hit_Head',''), ('hit-body','受击','胸部受击',1,'Hit_Chest',''),
 ('knockdown','受击','重击倒地',2,'Hit_Knockback',''),
 ('death-back','死亡','仰面倒下',1,'Death01',''), ('death-impact','死亡','击退后仰倒',2,'Hit_Knockback_RM','impact'),
 ('death-side','死亡','侧身倾倒',1,'Death01','side'), ('death-sink','死亡','失力缓慢倒地',2,'LayToIdle','reverse'),
]
# hip height/width, thigh, shin, boot half width, sole y, heel/toe, pelvis height, trunk length, waist seam
BODIES = { 'foot':(.59,.09,.29,.29,.055,-.035,-.055,.145,.10,.46,.145),
           'hero':(.61,.09,.29,.29,.064,-.0245,-.0635,.1475,.10,.46,.145),
           'skel':(.60,.085,.29,.30,.045,-.020,-.045,.145,.12,.46,.145),
           'ogre':(.43,.12,.21,.21,.085,-.035,-.08,.18,.08,.50,.21),
           'golem':(.50,.15,.22,.24,.12,-.050,-.12,.20,.10,.56,.24) }
P = [*PARENTS,0,8,10]; P[1]=12


def sole(r, half, y, heel, toe):
    return np.min([r.apply([x,y,z])[:,1] for x in (-half,half) for z in (heel,toe)], axis=0)


# Only two-hand adaptations need shape-specific upper limbs. Solve once at export,
# not in the viewer. Targets are two points on the *same* project sword handle.
ARMS = {'foot':(.23,.27,.27),'hero':(.25,.27,.27),'skel':(.21,.27,.29),
        'ogre':(.30,.25,.30),'golem':(.36,.26,.38)}


def double_grip(rot,phase,kind,body):
    sx,u,l=ARMS[body]; n=len(phase)
    keys=np.array([(0,-.015,-.075,.25,18,-22),(.20,-.105,.215,.235,-39,8),
                   (.33,-.115,.24,.245,-48,10),(.52,.01,-.04,.36,92,-17),
                   (.66,.065,-.17,.25,130,-32),(1,-.015,-.075,.25,18,-22)])
    ph=phase if kind=='two-cut' else .012*(1-np.cos(phase*np.pi*2))
    idx=np.minimum(len(keys)-2,np.searchsorted(keys[:,0],ph,side='right')-1)
    t=(ph-keys[idx,0])/(keys[idx+1,0]-keys[idx,0]); t=(t*t*(3-2*t))[:,None]
    val=keys[idx,1:]*(1-t)+keys[idx+1,1:]*t; grip=Rot.from_euler('XZ',val[:,3:],degrees=True)
    pos=val[:,:3]; anchors=[pos-grip.apply([0,.12,0]),pos]; out={}
    for i,(anchor,sign) in enumerate(zip(anchors,[1,-1])):
        d=anchor-[sign*sx,0,0]; dist=np.linalg.norm(d,axis=1,keepdims=True); axis=d/dist
        assert dist.max()<u+l, (body,dist.max())
        pole=np.tile([sign*.9,-.85,-.45],(n,1)); pole=ual.unit(pole-axis*(axis*pole).sum(axis=1,keepdims=True))
        along=(u*u-l*l+dist*dist)/(2*dist); elbow=axis*along+pole*np.sqrt(np.maximum(0,u*u-along*along))
        j=3+2*i
        out[j]=ual.redirect(rot[j],rot[1].apply(elbow)); out[j+1]=ual.redirect(rot[j+1],rot[1].apply(d-elbow))
        np.testing.assert_allclose(out[j].apply([0,-u,0])+out[j+1].apply([0,-l,0]),rot[1].apply(d),atol=1e-6)
    out[11]=rot[1]*grip
    if kind=='two-cut': out[11]=edge_first(out[11],rot[1].apply(pos),1.14)
    tracks=[]
    for j in (3,4,5,6,11):
        parent=out[P[j]] if P[j] in out else rot[P[j]]
        quat=(parent.inv()*out[j]).as_quat()
        for i in range(1,n):
            if quat[i-1]@quat[i]<0: quat[i]*=-1
        tracks.append(quat)
    return base64.b64encode(np.round(np.column_stack(tracks)*32767).astype('<i2').tobytes()).decode()


def bake(src, name, kind, group):
    seconds,w,rest,rot,hip=retarget(src,name,False,'raw',sword=False)
    phase=np.linspace(0,1,len(hip)); root=w['root'][1]; hip=(w['hips'][1]-rest['hips'][1])*.68
    # Strip accumulated travel, not the authored crouch/lunge. No actor path or AI here.
    hip[:,[0,2]] -= .68*(root-root[:1])[:,[0,2]]
    # Neutral/empty-hand wrist axes are not sword sockets. Upright carry with
    # a little wrist follow; retain the fall of the whole body on death.
    wrist=w['handslot.r'][0]; delta=wrist*wrist[0].inv()
    upright=Rot.from_euler('YX',[82,16],degrees=True)
    rot[11]=mix(rot[1],delta,.15)*upright
    if name in ('Sword_Attack','Sword_Regular_Combo','Sword_Dash_RM','Sword_Block') and not kind:
        raw=wrist*Rot.from_euler('YX',[-26,81],degrees=True)
        strength=np.minimum(1,np.minimum(phase/.12,(1-phase)/.16))
        rot[11]=mix(rot[11],raw,strength)
        if name!='Sword_Block': rot[11]=edge_first(rot[11],w['wrist.r'][1]-w['root'][1])
    for k in ['waist','foot.l','foot.r']: rot.append(w[k][0]*rest[k][0].inv())
    if kind=='two-cut':
        # An in-place heavy cut must not inherit the source lunge or a long raised step.
        # Use the stable guard stance under the authored shoulder-height weight transfer.
        _,stance,bind,neutral,_=retarget(src,'Sword_Idle',False,'raw',sword=False)
        def hold(r): return Rot.from_quat(np.tile(r[0].as_quat(),(len(phase),1)))
        hip[:]=(stance['hips'][1][0]-bind['hips'][1])*.68
        for j in (0,7,8,9,10): rot[j]=hold(neutral[j])
        for j,k in ((13,'foot.l'),(14,'foot.r')): rot[j]=hold(stance[k][0]*bind[k][0].inv())
        drive=np.interp(phase,[0,.32,.53,.72,1],[0,-1,1,.6,0]); twist=Rot.from_euler('YX',np.column_stack([13*drive,7*drive]),degrees=True)
        rot[1]=twist*hold(neutral[1]);rot[2]=hold(neutral[2]);rot[12]=mix(rot[0],rot[1],.45)
    if kind in ('left','right'):
        # Rotate the step's *direction*, not the actor: keep chest and boot toes facing forward.
        # Preserve sideways knee spacing from the neutral stance rather than toeing both feet inward.
        sign=1 if kind=='left' else -1
        turn=Rot.from_euler('Y',sign*79,degrees=True)
        for j in (7,8,9,10): rot[j]=turn*rot[j]*turn.inv()
        hip[:]=turn.apply(hip); hip[:,0]*=.72
    if kind=='side':
        fall=np.clip((phase-.08)/.40,0,1); fall=fall*fall*(3-2*fall)
        lateral=Rot.from_euler('Y',65*fall,degrees=True); roll=Rot.from_euler('Z',-49*fall,degrees=True)
        hip[:]=lateral.apply(hip); rot=[lateral*roll*r for r in rot]
    if kind=='impact': hip[:,2] += -.42*np.sin(np.pi/2*np.minimum(1,phase/.72))**2
    clearance=np.maximum(0,np.minimum.reduce([w['foot.'+s][1][:,1]+sole(rot[j],.055,-.104,-.055,.16) for s,j in [('l',13),('r',14)]])-.008)
    if kind=='two-cut': clearance[:]=0
    heights={}; falling= group=='死亡' or name=='Hit_Knockback'
    for body,(h,hx,u,l,half,y,heel,toe,pelvis,trunk,seam) in BODIES.items():
        hip_world=hip*(h/.59); hip_world[:,1]+=h; contact=[]
        for i,sign in enumerate([1,-1]):
            knee=hip_world+rot[0].apply([sign*hx,0,0])+rot[7+2*i].apply([0,-u,0])
            ankle=knee+rot[8+2*i].apply([0,-l,0]); contact.append(ankle[:,1]+sole(rot[13+i],half,y,heel,toe))
            if falling: contact.append(knee[:,1]-.05)
        if falling:
            chest=hip_world+rot[0].apply([0,pelvis,0])+rot[12].apply([0,seam,0]); head=chest+rot[1].apply([0,trunk-seam,0]);
            contact.extend([hip_world[:,1]-.09,chest[:,1]-.12,(head+rot[2].apply([0,.13,0]))[:,1]-.145]); lift=0
        else: lift=clearance*(h/.9167)
        off=hip_world[:,1]-h-np.minimum.reduce(contact)+lift
        if kind=='reverse': off=off[::-1]
        assert np.abs(off).max()<1; heights[body]=base64.b64encode(np.round(off*32767).astype('<i2').tobytes()).decode()
    if kind=='reverse':
        rot=[r[::-1] for r in rot]; hip=hip[::-1]; seconds*=1.3
    arms={b:double_grip(rot,phase,kind,b) for b in BODIES} if kind.startswith('two-') else {}
    return round(seconds,6),pack_pose(rot,P,hip),heights,arms


def main():
    parser=argparse.ArgumentParser(); parser.add_argument('ual1',type=Path); parser.add_argument('ual2',type=Path); args=parser.parse_args()
    sources=[None,Library(args.ual1,1),Library(args.ual2,2)]; catalog=[]
    for id,group,label,v,name,kind in ROWS:
        sec,data,y,arms=bake(sources[v],name,kind,group)
        catalog.append(dict(id=id,group=group,label=label,source=f'UAL{v} Standard · {name}',edit=kind,seconds=sec,
                            loop='Loop' in name or name=='Sword_Idle',data=data,heights=y,arms=arms))
    dest=ROOT/'src/content/animations/audition/quaternius.js'
    dest.write_text('// Generated by tools/animation/bake-audition.py. Quaternius UAL1/2 Standard (CC0). Preview only.\nconst AUDITION_CLIPS = '+json.dumps(catalog,ensure_ascii=False,separators=(',',':')).replace('},{','},\n{')+';\n',encoding='utf8')
    print(f'{len(catalog)} clips, {dest.stat().st_size:,} bytes')


if __name__=='__main__': main()
