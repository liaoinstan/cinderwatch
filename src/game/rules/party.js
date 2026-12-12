// The run owns the roster and item instances. Actors and formations belong to a board.
const PARTY_HALF_SLOTS=10, TALK_RANGE=2.5;
function newPartyRecord(id,def) {
  const record={id,def,equipment:{},down:false,actor:null};
  const badge={kind:'token',wearer:record};
  record.equipment.charm=badge;
  G.party.items.push(badge);
  G.party.roster.push(record);
  return record;
}
function equippedStats(record) {
  const stats={...statsAtLevel(record.def,G.party.level)};
  for(const item of Object.values(record.equipment)) for(const [key,bonus] of Object.entries(FIELD_EQUIPMENT[item.kind].stats)) {
    stats[key]+=bonus;
    if(key.endsWith('Resist')) stats[key]=Math.min(1,stats[key]);
  }
  return combatStats(stats);
}
function refreshPartyGear(record) {
  const f=record.actor;
  if(f && !f.dead) installAllyStats(f,equippedStats(record),f.hp/f.maxHp);
}
function canWear(record,item) {
  const armor=FIELD_EQUIPMENT[item.kind].armor;
  return !armor || record.def.armorTraining?.includes(armor);
}
function changePartyGear(item,record) {
  const party=G.party, old=item?.wearer;
  if(!item || !party?.items.includes(item) || (record && (!party.roster.includes(record) || !canWear(record,item))) || old===record) return false;
  const slot=FIELD_EQUIPMENT[item.kind].slot;
  if(old) delete old.equipment[slot];
  if(record) {
    const previous=record.equipment[slot];
    if(previous) previous.wearer=null;
    record.equipment[slot]=item;
  }
  item.wearer=record;
  if(old) refreshPartyGear(old);
  if(record) refreshPartyGear(record);
  return true;
}
function partySlotsUsed() {
  return G.party.roster.reduce((n,r)=>n+(r.def.hero?2:1),0);
}
function bindPartyCaptain(h,fallen) {
  const p=G.party, entry=p.roster[0];
  entry.actor=h; entry.down=false; h.partyRecord=entry; h.level=p.level;
  installAllyStats(h,equippedStats(entry));
  if(fallen && p.formation) {
    const old=p.formation, fresh=p.formation=createFormation(h,old.cfg);
    fresh.members=old.members; fresh.count=old.count;
    for(const f of fresh.members) if(f) {
      dropRetinueTarget(f); f.squad=fresh; f.rejoining=true; f.trailAt=-1; f.scan=0; f.anchorX=null;
      if(f.ownedRetinue) f.ownedRetinue.root=fresh;
    }
  }
}
function fieldPartyMember(record,position) {
  const p=G.party,h=G.hero;
  const s=p.formation ??= createFormation(h,{cap:PARTY_HALF_SLOTS-2,leash:9.5});
  if(G.retinue) G.retinue.root=s;
  const slot=s.members.findIndex(f=>!f);
  if(slot<0) return false;
  const def=record.def;
  const at=position || retinueSpot(h,def.rad ?? .24,Math.sin(slot*2.4)*1.4,Math.cos(slot*2.4)*1.4);
  if(!at) return false;
  if(def.hero) ensureHeroKit(def);
  const f=makeFollower(s,slot,def,at);
  f.isHero=!!def.hero; f.holdX=f.x; f.holdZ=f.z;
  f.level=p.level; f.partyRecord=record; record.actor=f; record.down=false;
  if(record.summonReadyAt>G.t) f.ownedRetinue={readyAt:record.summonReadyAt,retryAt:0,count:0,pool:[]};
  installAllyStats(f,equippedStats(record));
  s.members[slot]=f; s.count++; G.men.push(f);
  return true;
}
function recruitNearby(npc) {
  const p=G.party,h=G.hero;
  if(G.phase!=='play' || !p?.posts.includes(npc) || npc.service || !h || h.dead || !nearTownPost(npc) ||
     p.roster.some(r=>r.id===npc.id) || partySlotsUsed()+(npc.def.hero?2:1)>PARTY_HALF_SLOTS) return false;
  const r=newPartyRecord(npc.id,npc.def);
  fieldPartyMember(r,{x:npc.x,y:npc.y,z:npc.z});
  p.posts.splice(p.posts.indexOf(npc),1);
  return true;
}
function nearTownPost(npc) {
  const h=G.hero;
  return h && !h.dead && dist2(h.x,h.z,npc.x,npc.z)<=TALK_RANGE**2 &&
    groundLineClear(G.B,h.x,h.z,npc.x,npc.z,0,h.y);
}
function setupPartyBoard() {
  const h=G.hero, config=G.stage?.recruitment;
  if(!h) {if(G.party?.run!==G.run) G.party=null; return;}
  if(G.party?.run!==G.run) {
    G.party={run:G.run,level:1,xp:0,nextXp:partyLevelCost(1),talentPoints:0,claimed:new Set(),items:FIELD_PACK.map(kind=>({kind,wearer:null})),roster:[]};
    newPartyRecord(h.def.id,h.def);
  }
  const p=G.party;
  p.formation=null; p.posts=[]; p.pending=null; p.infirmary=null;
  bindPartyCaptain(h);
  for(const member of p.roster.slice(1)) {
    member.actor=null; member.summonReadyAt=0;
    if(!member.down && !fieldPartyMember(member)) member.down=true;
  }
  if(!config) return;
  const place=G.B.custom.district;
  const add=(id,def,[lx,lz],service=false)=>{
    if(!service && p.roster.some(r=>r.id===id)) return;
    const x=place.x+place.scale*lx, z=place.z+place.scale*lz, rad=def.rad ?? .24;
    // Resolve once on deployment so incidental dressing cannot put a recruit inside a prop.
    for(let ring=0;ring<=5;ring++) for(let i=0;i<(ring?8:1);i++) {
      const px=x+.35*ring*Math.cos(i*HPI/2),pz=z+.35*ring*Math.sin(i*HPI/2);
      const y=groundFloor(G.B,px,pz,rad);
      if(!Number.isFinite(y) || p.posts.some(n=>dist2(n.x,n.z,px,pz)<.75**2)) continue;
      const npc={id,def,x:px,y,z:pz,yaw:.4,scale:def.scale ?? def.scaleAtLevel?.(0) ?? 1,
        rad,ph:i,mv:0,atk:-1,flash:0,flinch:0,draw:0,pitch:0,service};
      p.posts.push(npc);
      if(service) p.infirmary=npc;
      return;
    }
    throw Error('No accessible town post for '+id);
  };
  const heroes=Object.values(SOLDIER).filter(d=>d.hero).sort((a,b)=>a.heroOrder-b.heroOrder);
  heroes.forEach((d,i)=>{if(config.heroPosts[i]) add(d.id,d,config.heroPosts[i]);});
  for(const [id,type,x,z] of config.contracts) add(id,SOLDIER[type],[x,z]);
  add('infirmary',SOLDIER.footman,config.infirmary,true);
}
function releasePartyBoard() {
  if(!G.party) return;
  G.party.formation=null; G.party.infirmary=null; G.party.pending=null; G.party.posts.length=0;
  for(const entry of G.party.roster) entry.actor=null;
}
function recoverParty() {
  const p=G.party;
  if(G.phase!=='play' || !p?.infirmary || !nearTownPost(p.infirmary)) return false;
  for(const member of p.roster.slice(1)) if(member.down) fieldPartyMember(member);
  return true;
}
function drawTownPosts() {
  for(const npc of G.party.posts) {
    npc.drawn=inView(npc.x,npc.y+1,npc.z,2.3);
    if(!npc.drawn) continue;
    if(npc.def.hero) ensureHeroKit(npc.def);
    drawFocusableModel(npc);
  }
}
function drawFormingRetinue(s) {
  if(s?.rising && s.cfg.drawForming) for(const f of s.members)
    if(f?.riseLeft>0 && inView(f.x,f.y+.7,f.z,2.6)) s.cfg.drawForming(f,1-f.riseLeft/s.cfg.riseTime);
}
