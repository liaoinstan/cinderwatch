const PARTY_PANEL=(()=>{
  const by=id=>document.getElementById(id), panel=by('party-panel'), body=by('party-body'), trigger=by('party-button');
  const tr=(zh,en)=>I18N.lang==='en'?en:zh;
  const names={
    heavy:['重甲','Heavy'],light:['轻甲','Light'],cloth:['布甲','Cloth'],armor:['护甲','Armor'],charm:['饰物','Charm'],
    regenFlat:['固定回血/秒','Regen/sec'],regen:['生命回复率/秒','HP regen %/sec'],
    maxHp:['生命','Health'],attackPower:['攻击','Attack'],physicalResist:['物抗','Physical resist'],magicResist:['法抗','Magic resist'],
    moveSpeed:['移速','Move speed'],castSpeed:['施法速度','Cast speed'],slowResist:['减速抗性','Slow resist'],
  };
  let member, enabled=false, wasPaused=false;
  function label(key){return tr(...names[key]);}
  function unitName(n) {
    if(n.service) return tr('军需医官','Field medic');
    if(n.def.hero) return tr(n.def.name,n.def.enName);
    const title=n.def.attack==='bow' ? tr('佣兵弓手','Hired archer') : tr('佣兵盾卫','Hired shield');
    return title+' '+n.id.split('-').at(-1);
  }
  function node(parent,tag,content,cls) {
    const el=document.createElement(tag);
    if(content!==undefined) el.textContent=content;
    if(cls) el.className=cls;
    parent.append(el);return el;
  }
  function button(parent,caption,action,id) {
    const el=node(parent,'button',caption,'hud-plate hud-button');
    el.type='button'; el.onclick=action; if(id) el.id=id;
    return el;
  }
  function sync(){trigger.hidden=!enabled || !G.party || !G.hero;trigger.textContent=tr('背包 [I]','Pack [I]');}
  function close() {
    if(!panel.open) return;
    panel.close(); G.paused=wasPaused; trigger.blur();
    UI.dropTouches(); UI.keys.clear(); UI.gp.waitNeutral=true;
  }
  function open(title) {
    if(!G.party || G.phase!=='play' || BATTLE_SETTINGS.active) return false;
    if(!panel.open){wasPaused=G.paused;G.paused=true;UI.suspendInput();panel.showModal();}
    by('party-title').textContent=title;by('party-close').ariaLabel=tr('关闭','Close');
    body.replaceChildren();return true;
  }
  function amount(key,n) {
    if(key==='regen' || key.endsWith('Resist') || key==='castSpeed') return Math.round(n*100)+'%';
    return String(Math.round(n*100)/100);
  }
  function itemRow(parent,item,worn) {
    const def=FIELD_EQUIPMENT[item.kind], row=node(parent,'div',undefined,'pack-item'), info=node(row,'div');
    const meta=def.armor?label(def.armor):label(def.slot);
    node(info,'strong',tr(...def.name));
    const bonuses=Object.entries(def.stats).map(([k,v])=>label(k)+' +'+amount(k,v));
    node(info,'small',[meta,...bonuses].join(' · '));
    const ok=canWear(member,item);
    const action=button(row,worn?tr('卸下','Remove'):ok?tr('穿戴','Equip'):tr('未精通','Untrained'),()=>{
      if(changePartyGear(item,worn?null:member)) {pack(member);by('party-member').focus();}
    });
    action.disabled=!worn && !ok; action.dataset.item=item.kind;action.dataset.worn=String(worn);
  }
  function pack(current) {
    if(!open(tr('小队行囊','Company pack'))) return;
    const p=G.party;
    member=p.roster.includes(current)?current:p.roster.includes(member)?member:p.roster[0];
    const top=node(body,'div',undefined,'pack-row'), select=node(top,'select'); select.id='party-member';
    select.ariaLabel=tr('装备穿戴者','Wearer');
    for(const r of p.roster) select.add(new Option(unitName(r)+(r===p.roster[0]?tr(' · 队长',' · Captain'):'')+(r.down?tr(' · 倒地',' · Down'):''),r.id));
    select.value=member.id;select.onchange=()=>{pack(p.roster.find(r=>r.id===select.value));by('party-member').focus();};
    node(top,'span',tr('编制 ','Slots ')+partySlotsUsed()/2+' / '+PARTY_HALF_SLOTS/2,'pack-hint');
    if(p.infirmary) button(top,tr('查看招募处','Find recruits'),()=>{
      close();camGrab();CAM.za=null;CAM.mzoom=1.65;clampCamPos(p.infirmary.x,p.infirmary.z+2,CAM.mzoom);
      UI.heroSelected=G.hero;UI.banner(tr('点击金色交谈标记，队长会走过去。','Click a gold speech marker to approach.'),3);
    },'party-locate');
    const stats=member.down?equippedStats(member):member.actor?.stats || equippedStats(member);
    node(body,'p',[tr('精通 ','Training ')+(member.def.armorTraining || []).map(label).join(' / '),
      ...['maxHp','attackPower','regenFlat','regen','physicalResist','magicResist','moveSpeed','castSpeed','slowResist'].map(k=>label(k)+' '+amount(k,stats[k]))].join('　'),'pack-stats');
    node(body,'h3',tr('身上装备','Equipped'));
    for(const slot of ['armor','charm']) {
      if(member.equipment[slot]) itemRow(body,member.equipment[slot],true);
      else node(body,'div',label(slot)+' · '+tr('空','Empty'),'pack-item pack-hint');
    }
    node(body,'h3',tr('共享背包','Shared pack'));
    const loose=p.items.filter(item=>!item.wearer);
    for(const item of loose) itemRow(body,item,false);
    if(!loose.length) node(body,'p',tr('背包已空。','The pack is empty.'),'pack-hint');
  }
  function dialogue(n) {
    if(!nearTownPost(n) || !open(unitName(n))) return;
    const profile=n.def.profile?.[I18N.lang];
    const cost=n.def.hero?1:.5, p=G.party;
    if(n.service) {
      const down=p.roster.filter(r=>r.down).length;
      node(body,'p',down?tr('伤员已经安顿好了。要我帮他们重新归队吗？','Your wounded are resting. Shall I get them back on their feet?'):
        tr('守军的绷带和床位都备好了。有人倒下，就带名册来找我。','Bandages and beds are ready. Return here if a companion falls.'));
      const foot=node(body,'footer');
      button(foot,tr('返回','Leave'),close);
      button(foot,tr('救治队员','Rally the wounded')+' ('+down+')',()=>{recoverParty();close();},'party-revive').disabled=!down;
      return;
    }
    node(body,'p',n.def.hero?tr('西门还需要人手。我愿意与你并肩作战。','The west gate needs us. I will fight at your side.'):
      n.def.attack==='bow'?tr('我会跟住队形。只要有人掩护，弓弦就不会停。','Keep a shield ahead of me and I will keep the arrows flying.'):
      tr('我的盾还能挡一阵。队长，算我一个？','My shield will hold. Got room for me, captain?'));
    if(profile) node(body,'p',profile.role+' · '+profile.traits,'pack-hint');
    node(body,'p',tr('占用编制 ','Slot cost ')+cost+'　'+tr('已用 ','Used ')+partySlotsUsed()/2+' / '+PARTY_HALF_SLOTS/2,'pack-hint');
    const foot=node(body,'footer');button(foot,tr('改日再谈','Maybe later'),close,'party-decline');
    const full=partySlotsUsed()+2*cost>PARTY_HALF_SLOTS;
    button(foot,full?tr('编制已满','Company full'):tr('邀请入队','Recruit'),()=>{
      if(recruitNearby(n)){close(); UI.banner(unitName(n)+tr(' 已加入小队',' joined the company'),2);}
    },'party-recruit').disabled=full;
  }
  function nextLeg(pending) {
    const p=G.party,h=G.hero, goal=pending.legs.shift();
    if(goal && heroMoveTo(goal[0],goal[1])) {pending.order=h.order;p.pending=pending;return;}
    p.pending=null; UI.heroBlocked();
  }
  function approach(n) {
    const h=G.hero,p=G.party;
    if(!h || h.dead || G.phase!=='play') return;
    UI.heroSelected=h;UI.closeMenu();p.pending=null;
    if(nearTownPost(n)) {dialogue(n);return;}
    const legs=[];
    const gate=G.B.gates.find(g=>g.id===G.stage.recruitment.gate);
    if(gate && h.x<gate.x+4 && h.z>gate.z-1) {
      const via=G.stage.recruitment.approachVia;
      if(via && dist2(h.x,h.z,...via)<dist2(h.x,h.z,gate.x,gate.z)) legs.push(via);
      legs.push([gate.x,gate.z+1],[gate.x,gate.z-4.8]);
    }
    legs.push([n.x,n.z]);
    nextLeg({npc:n,legs,hero:h});
  }
  function checkArrival() {
    const p=G.party,q=p.pending,h=G.hero;
    if(h!==q.hero || h.dead || G.phase!=='play' || (h.order && h.order!==q.order)){p.pending=null;return;}
    if(nearTownPost(q.npc)) {
      p.pending=null; h.order=null;h.holdX=h.x;h.holdZ=h.z;
      dialogue(q.npc);
    } else if(!h.order) nextLeg(q);
  }
  function talkNearest() {
    if(!G.hero || G.hero.dead) return;
    let nearest, best=Infinity;
    for(const n of G.party.posts) {
      const d=dist2(n.x,n.z,G.hero.x,G.hero.z);
      if(d<best && nearTownPost(n)){nearest=n;best=d;}
    }
    if(nearest) approach(nearest);
    else UI.banner(tr('到东门后的钟市，靠近居民交谈。','Visit the market behind the east gate to speak with recruits.'),3);
  }
  function drawPosts(c) {
    const d=R.dpr || 1;
    c.save();c.font='bold '+Math.round(13*d)+'px sans-serif';c.textAlign='center';c.textBaseline='middle';
    for(const n of G.party.posts) {
      n.visible=inView(n.x,n.y+1,n.z,2);
      if(!n.visible) continue;
      const at=UI.proj(n.x,n.y+1.95*n.scale,n.z);
      n.sx=at.x;n.sy=at.y;
      c.fillStyle='#171a1e';c.strokeStyle=n.service?'#a0cfb7':'#e2bf7a';c.lineWidth=d;
      c.beginPath();c.arc(at.x,at.y,7*d,0,TAU);c.fill();c.stroke();
      c.fillStyle=c.strokeStyle;c.fillText(n.service?'+':'···',at.x,at.y);
    }
    c.restore();
  }
  function pickPost(x,y) {
    if(G.phase!=='play') return false;
    const d=R.dpr || 1; let found,best=Infinity;
    for(const n of G.party.posts) if(n.visible) {
      const foot=UI.proj(n.x,n.y,n.z);
      const dx=(n.sx-x)/d,dy=(y-clamp(y,n.sy,Math.max(foot.y,n.sy)))/d,score=dx*dx+dy*dy;
      if(score<(UI.touch?15:10)**2 && score<best){best=score;found=n;}
    }
    if(found) approach(found); return !!found;
  }
  trigger.onclick=()=>pack();by('party-close').onclick=close;
  panel.addEventListener('cancel',e=>{e.preventDefault();close();});
  panel.addEventListener('keydown',e=>{if(e.code==='KeyI' && !e.repeat){e.preventDefault();close();}});
  return {get active(){return panel.open;},enable(){enabled=true;sync();},sync,pack,talkNearest,drawPosts,pickPost,checkArrival};
})();
