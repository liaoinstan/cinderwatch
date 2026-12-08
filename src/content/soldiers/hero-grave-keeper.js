// The undertaker still wears the town's brass keys; only one half of his face is bone.
const GRAVE_KEEPER_RIG = { ...SPEC.foot, hip:.61, shX:.25, stride:.51 };
let graveKeeperKit;
function buildGraveKeeperKit() {
  const soot=C(0x29232e), plum=C(0x523c53), hem=C(0x715569), veil=C(0x39303e), bone=C(0xe0d5b6),
    brass=C(0xae8853), skin=C(0xb99885), soul=C(0x3ab799), dark=C(0x211b22);
  const cloth={l:L_CLOTH,rough:.96}, metal={l:L_METAL,rough:.56};
  const part=(make,r)=>new PartBatch(make,4,{rad:r});
  function wisp(S,x,y,z,w,h){S.add(gOct(),{p:[x,y,z],s:[w,h,w],c:soul,emis:.46,jit:0});}
  const rig={
    pelvis:part(S=>{S.box(.34,.14,.23,0,0,0,soot,cloth); S.box(.35,.045,.245,0,.025,0,brass,metal);
      // Brass-bound register of the dead, carried opposite the ring of keys.
      S.box(.092,.154,.13,-.161,-.057,.059,bone,{});
      for(const x of [-.214,-.112]) S.box(.016,.177,.151,x,-.055,.06,plum,cloth);
      S.box(.115,.028,.155,-.16,-.045,.061,brass,metal);
      for(const x of [.085,.12]){S.seg([x,.02,.13],[x,-.074,.145],.009,.009,brass,{n:4}); S.box(.027,.018,.017,x+.008,-.064,.146,brass,metal);}},.2),
    waist:part(S=>S.box(.30,.17,.22,0,.08,0,veil,cloth),.16),
    torso:part(S=>{S.box(.325,.29,.22,0,.27,0,soot,cloth); S.ico(.25,0,.36,-.01,plum,{...cloth,d:1,sc:[1.12,.55,.71]});
      // Funerary stole with two mismatched ends and a clasp cut from a single rib.
      for(const s of [-1,1]){S.seg([s*.13,.39,.11],[s*.085,.17,.13],.043,.028,veil,{...cloth,n:4});
        S.seg([s*.2,.413,.116],[s*.106,.38,.173],.022,.019,bone,{n:5});
        S.seg([s*.106,.38,.173],[s*.024,.303,.175],.019,.012,bone,{n:5});
        S.seg([s*.127,.386,.161],[s*.123,.326,.17],.015,.005,bone,{n:4});}
      S.loft([[.363,.162,.136],[.403,.198,.15],[.455,.134,.102]],9,veil,cloth);
      wisp(S,0,.304,.181,.028,.04); S.box(.29,.35,.045,0,.22,-.135,plum,cloth);},.27),
    head:part(S=>{
      // The face sits inside the cowl rather than on top of a solid purple head.
      const rim=[[-.12,-.024,.077],[.114,-.035,.071],[.149,.105,.119],[.114,.231,.141],
        [.018,.292,.14],[-.09,.25,.144],[-.151,.145,.116]];
      const lining=rim.map(([x,y,z])=>[x*.76,.128+(y-.128)*.77,z-.029]);
      const crown=rim.map(([x,y])=>[x*1.05,y+.02,-.035]);
      for(let i=0;i<rim.length;i++){
        const j=(i+1)%rim.length;
        S.quad(rim[i],rim[j],lining[j],lining[i],i===4?hem:veil,L_CLOTH,.96);
        S.quad(crown[i],crown[j],rim[j],rim[i],plum,L_CLOTH,.96);
        S.tri(crown[j],crown[i],[-.018,.157,-.19],plum,L_CLOTH,.96);
        S.tri(lining[i],lining[j],[0,.13,-.06],soot,L_CLOTH,.98);
      }
      S.loft([[.038,.055,.052,.032],[.132,.102,.093,.022],[.207,.095,.084,.015]],8,skin);
      addInsetEye(S,.047,.149,.109,.023,.008,bone,dark);
      S.seg([.023,.162,.11],[.072,.17,.089],.008,.01,soot,{n:4});
      S.seg([0,.156,.109],[.007,.113,.133],.012,.02,skin,{n:5});
      // Brow and cheekbone turn around a recessed socket. Keep the other cheek exposed.
      const mask=[[-.002,.112,.136],[.012,.162,.14],[.002,.202,.125],[-.076,.199,.114],[-.105,.156,.078],[-.085,.099,.10]];
      const eye=[[-.029,.135,.137],[-.014,.153,.14],[-.026,.168,.139],[-.067,.172,.127],[-.081,.152,.117],[-.065,.131,.125]];
      for(let i=0;i<mask.length;i++){
        const j=(i+1)%mask.length;
        S.quad(mask[i],mask[j],eye[j],eye[i],bone,L_BONE,.85);
        S.tri(eye[i],eye[j],[-.046,.151,.111],dark,L_PLAIN,.97);
      }
      wisp(S,-.046,.151,.129,.013,.016);
      S.loft([[.044,.031,.023,.09,-.032],[.071,.05,.028,.091,-.041],[.112,.047,.029,.09,-.042]],6,bone);
      S.box(.063,.019,.015,-.042,.084,.118,dark,{});
      for(const x of [-.064,-.042,-.02]) S.seg([x,.097,.122],[x+.002,.081,.128],.009,.006,bone,{n:4});
    },.21),
    uArm:part(S=>{S.box(.114,.26,.122,0,-.13,0,plum,cloth); S.ico(.111,0,-.03,0,soot,{...cloth,d:0,sc:[1,.7,1]});},.1),
    lArm:part(S=>{S.seg([0,0,0],[0,-.20,0],.064,.081,veil,{...cloth,n:6}); S.cyl(.078,.025,0,-.195,0,brass,{...metal,n:6}); S.box(.08,.102,.086,0,-.249,0,skin,{});},.085),
    uLeg:part(S=>{S.seg([0,.012,0],[0,-.285,-.012],.103,.122,soot,{...cloth,n:5}); S.box(.078,.28,.033,0,-.133,.091,plum,cloth);},.13),
    lLeg:KIT.foot.lLeg, boot:KIT.foot.boot,
  };
  finishHumanoidKit(rig,.145);
  const staff=part(S=>{ // A crooked ossuary crook, open on one side around the captive flame.
    S.seg([0,-.45,0],[0,.61,0],.031,.027,soot,{l:L_WOOD,n:7});
    for(const y of [-.42,-.065,.055,.55]) S.cyl(.037,.03,0,y,0,brass,{...metal,n:6});
    const p=[[0,.6,0],[-.104,.73,0],[-.125,.88,0],[-.056,.986,0],[.07,.962,0],[.106,.90,0]];
    for(let i=1;i<p.length;i++) S.seg(p[i-1],p[i],.041-i*.003,.039-i*.005,bone,{n:5});
    S.seg([0,.61,0],[.07,.73,0],.036,.012,bone,{n:5}); wisp(S,0,.87,0,.058,.10);
  },.29);
  return {rig,staff};
}
function graveKeeperRise(f) {
  if(!inView(f.x,f.y,f.z,3)) return;
  fxTimed(4,f.x,f.y+.055,f.z,1.3,1.3,.4,1.7,1.15,.65,.46,{ground:true});
  fxSparks(f.x,f.y+.12,f.z,5,1.2,.55,1.9,1.25,{grav:1.4,size:.06});
}
registerSoldier({
  armorTraining:['cloth','light'],
  id:'hero-grave-keeper', hero:true, heroOrder:3, name:'维尔 · 死者', enName:'Vael · The Dead One',
  motion:HUMANOID.staffHero, attackPose:'spell',
  profile: {
    'zh': { role: '死灵法师 · 骸骨召唤',
      story: '传言，这场灾难就是他带来的，如今，他带着亡灵大军来抵御灾厄，到底谁才是天灾？',
      traits: '魂火弹攻击单个敌人。每 30 秒自动召唤最多 4 名双倍生命的骷髅，场上最多 8 名。它们随维尔迎战或撤退，维尔阵亡时也会倒下。' },
    'zh-TW': { role: '死靈法師 · 骸骨召喚',
      story: '傳言，這場災難就是他帶來的，如今，他帶著亡靈大軍來抵禦災厄，到底誰才是天災？',
      traits: '魂火彈攻擊單個敵人。每 30 秒自動召喚最多 4 名雙倍生命的骷髏，場上最多 8 名。牠們隨維爾迎戰或撤退，維爾陣亡時也會倒下。' },
    'en': { role: 'Necromancer · Bone retinue',
      story: 'Rumor has it he brought this calamity upon us. Now he comes with an undead army to ward it off. Who is the real scourge?',
      traits: 'Soul bolts strike one foe. Every 30 seconds Vael automatically raises up to four skeletons with double health, to a maximum of eight. They follow him into battle or retreat, and fall when he does.' },
  },
  portraitGrid:['....okko.....','...okssko....','..okssskko.C.','..okBbbkkoBCB','..oBoBbkko.B.','..okBwbko..W.','...oBbkoo..W.','..osgGgkso.W.','.osksCskksoW.','.okskkkskkoW.'],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:240, attackPower:16, moveSpeed:3.05, magicResist:.15, regenFlat:38.4 },
  scale:1.08,rad:.30,mass:6,hitH:.98,
  basicAttack:{kind:'spell',castTime:.35,cooldown:.85,range:5.8,air:true,fire(h,m){const p=heroSpellOrigin(h); shootSpiritBolt(p.x,p.y,p.z,m,h.dmg,9);}},
  passive:HERO_TRAIT.retinue({source:'monster',attack:'melee',castTime:.7,memberStats:(def,hp)=>({moveSpeed:2.6,regenFlat:hp*.08}),riseTime:1.1,label:'raiseRetinue',batch:4,cap:8,cooldown:30,hpMul:2,leash:6,roster:['skel','knight','drummer'],
    tint:[.57,1.16,.91],eyeGlow:[.65,3.1,1.9],onAppear:graveKeeperRise,
    drawForming(f,phase){drawAssembly(f,phase);},onSummon(h){sfx('boneRattle',h.x,h.z,.8);}}),
  initKit(){graveKeeperKit=buildGraveKeeperKit();},
  model(e,rig=rigHumanoid){e.weapon=graveKeeperKit.staff; return rig(graveKeeperKit.rig,GRAVE_KEEPER_RIG,e);},
});
