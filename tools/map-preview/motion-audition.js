// One offline selection, one decoded clip. All units render their normal meshes/accessories.
// No mutation of registered definitions, no battle clock, events, hit flash or debris.
function createMotionAudition(redraw, setPaused) {
  const $=id=>document.getElementById(id), group=$('audit-group'), clip=$('audit-clip'), slider=$('audit-phase');
  const gear=$('audit-gear'), speed=$('audit-speed'), note=$('audit-note'), repeat=$('audit-loop');
  const catalog=[...AUDITION_CLIPS,
    {id:'bow',group:'射击与投掷',label:'开弓与撒放',source:'项目原创骨架片段 · 搭箭／引弓／撒放／收势',seconds:1.05},
    {id:'spell-cycle',group:'施法',label:'起手 → 蓄力 → 释放 → 收势',source:'UAL1 Standard · 四段顺序连播',
      sequence:['spell-in','spell-hold','spell-release','spell-out']}];
  const byId=new Map(catalog.map(d=>[d.id,d]));
  const sequence=byId.get('spell-cycle'); sequence.seconds=sequence.sequence.reduce((s,id)=>s+byId.get(id).seconds,0);
  const edits={left:'项目改编：从向前步态派生左侧移',right:'项目改编：从向前步态派生右侧移',
    'two-guard':'项目改编：按体型烘焙双手握柄','two-cut':'项目改编：按体型烘焙过顶劈斩',
    impact:'项目改编：击退倒地，保留末姿',side:'项目改编：侧身失衡倒地',reverse:'项目改编：倒放起身并放慢'};
  let selected, phase=0, cache=null, bodyCache=null, live=false, heldAtEnd=false;
  const state={body:null,attachment:'',headY:0,gripError:null};
  for(const g of new Set(catalog.map(d=>d.group))) group.add(new Option(g,g));
  function showTime(){slider.value=Math.round(phase*1000); $('audit-time').textContent=`${(phase*selected.seconds).toFixed(2)} / ${selected.seconds.toFixed(2)} 秒`;}
  function choose(){if(heldAtEnd && live)setPaused(false);heldAtEnd=false;selected=byId.get(clip.value); phase=0; cache=bodyCache=null; repeat.checked=!!selected.loop;
    note.textContent=selected.source+(selected.edit?' · '+edits[selected.edit]:'')+(selected.group==='冲锋'?' · 原地展示冲刺姿势':'');showTime();redraw();}
  group.onchange=()=>{clip.replaceChildren(); for(const d of catalog) if(d.group===group.value) clip.add(new Option(d.label,d.id)); choose();};
  clip.onchange=choose; group.value='移动'; group.onchange();
  slider.oninput=()=>{heldAtEnd=false;phase=+slider.value/1000;setPaused(true);showTime();redraw();};
  $('audit-replay').onclick=()=>{heldAtEnd=false;phase=0;setPaused(false);showTime();redraw();}; gear.onchange=redraw;
  function tick(dt){if(!dt)return; phase+=dt*(+speed.value)/selected.seconds;
    if(phase>=1){ if(repeat.checked) phase%=1; else {phase=1;heldAtEnd=true;setPaused(true);} } showTime();}
  function bodyFor(sp){return sp===SPEC.skel?'skel':sp===SPEC.ogre?'ogre':sp===SPEC.golem?'golem':sp===SPEC.foot?'foot':'hero';}
  function values(encoded){const s=atob(encoded),v=new Float32Array(s.length/2);for(let i=0;i<v.length;i++)v[i]=((s.charCodeAt(i*2)|s.charCodeAt(i*2+1)<<8)<<16>>16)/32767;return v;}
  function decoded(d,body){
    if(cache?.id!==d.id){cache={id:d.id,track:rigidClip(d.seconds,d.data)};bodyCache=null;}
    if(bodyCache?.body!==body){bodyCache={body,y:values(d.heights[body]),arms:d.arms[body]?values(d.arms[body]):null};}
  }
  const armSlots=[3,4,5,6,11], props={sword:'sword',great:'greatsword',staff:'staff'};
  function sample(d,t,body){decoded(d,body);const c=cache.track;sampleRigid(c,t,rigidPose);
    const f=t*c.last,i=Math.min(c.last-1,Math.floor(f)),a=f-i;
    const ratio=(body==='hero' ? .61 : SPEC[body].hip)/.59; rigidPose[0]*=ratio; rigidPose[2]*=ratio;
    rigidPose[1]=lerp(bodyCache.y[i],bodyCache.y[i+1],a);
    const arms=bodyCache.arms;if(arms)for(let j=0;j<5;j++)for(let k=0;k<4;k++){
      const idx=i*20+j*4+k;rigidPose[3+armSlots[j]*4+k]=lerp(arms[idx],arms[idx+20],a);}
  }
  function equip(e){const I=KIT.item;
    let choice=gear.value;
    if(choice==='auto'){
      const g=selected.group,id=selected.id;
      choice=id==='bow'?'bow':g==='双手大剑'?'great':g==='施法'?'staff':
        ['jab','cross','hook','claw','throw'].includes(id)?'none':
        ['cut','combo','parry','shield-rush','shield-bash','idle-sword','idle-shield','sword-rush'].includes(id)?'sword':id==='idle-torch'?'torch':'model';
    }
    if(choice!=='model'){ e.weapon=I[props[choice]]||null;
      e.wScale=1;e.shield=choice==='sword'?I.shieldH:null;e.bow=choice==='bow';e.torch=choice==='torch';}
    state.attachment=choice==='model'?(e.bow?'bow':e.torch?'torch':e.weapon?'weapon':'none'):choice;
  }
  const anchor=new THREE.Vector3();
  function rig(kit,sp,e){let d=selected,t=phase;const body=bodyFor(sp);state.body=body; state.gripError=null;
    if(d.id==='bow'){
      e.draw=t<.68?t/.68:0;e.release=t>=.68?1-(t-.68)/.32:0;e.pitch=.06;
      sampleRigid(BATTLE_CLIPS.bow,t,rigidPose);aimBowPose(e.pitch);
      const head=submitHumanoidPose(kit,sp,e,.7);state.headY=head.elements[13]/e.scale;return head;
    }
    if(d.sequence){let time=t*d.seconds; for(const id of d.sequence){const part=byId.get(id); d=part;t=sat(time/d.seconds);if(time<=d.seconds)break;time-=d.seconds;}}
    sample(d,t,body);const head=submitHumanoidPose(kit,sp,e,.7);
    if(d.edit.startsWith('two-'))state.gripError=anchor.set(0,-.12,0).applyMatrix4(_M[8]).distanceTo(RIGOUT.handL)/e.scale;
    state.headY=head.elements[13]/e.scale; return head;
  }
  function renderRig(kit,sp,e){
    // Definitions populate defaults just before calling the rig. Do not leak temporary props
    // into the next draw (especially an unarmed unit with no weapon assignment of its own).
    const {weapon,shield,wScale,bow,torch}=e; equip(e);
    try {return rig(kit,sp,e);} finally {e.weapon=weapon;e.shield=shield;e.wScale=wScale;e.bow=bow;e.torch=torch;}
  }
  return {rig:renderRig,tick,get enabled(){return live;},set enabled(v){live=v;},get ended(){return phase>=1&&!repeat.checked;},
    rewind(){heldAtEnd=false;phase=0;showTime();},inspect(){return {id:selected.id,phase,...state};}};
}
