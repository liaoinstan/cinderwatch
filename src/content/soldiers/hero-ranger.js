// Ashwood scout: hood, split mantle and a high quiver silhouette; no spare blade.
// The mantle and arrows are baked into the torso, not simulated as separate props.
let rangerKit;
function buildRangerKit() {
  const k={...KIT.foot}, pine=C(0x555c3b), moss=C(0x72754d), shade=C(0x33372b),
    hair=C(0x49372c), rawhide=C(0x794d34), tan=C(0xc39768), ember=C(0xbd6637), skin=C(0xc59672);
  const cloth={l:L_CLOTH,rough:.95}, hide={rough:.88}, wood={l:L_WOOD,n:5};
  k.head=new PartBatch(S=>{
    S.loft([[.039,.039,.041,.044],[.082,.076,.073,.028],[.13,.093,.083,.024],[.20,.087,.077,.018]],8,skin);
    S.cyl(.042,.089,0,.02,.013,skin,{n:7});
    for(const side of [-1,1]){
      addInsetEye(S,side*.04,.141,.104,.022,.009,tan,COL.woodD);
      S.seg([side*.019,.154,.102],[side*.062,.16,.089],.006,.008,hair,{n:4});
      S.seg([side*.081,.184,.054],[side*.092,.022,.078],.022,.014,hair,{n:5});
    }
    S.seg([0,.141,.099],[0,.112,.119],.009,.014,skin,{n:5});
    S.box(.033,.008,.01,0,.08,.099,rawhide,{});
    const rim=[[-.113,-.013,.088],[.104,-.012,.093],[.137,.103,.125],[.103,.214,.145],
      [-.009,.267,.15],[-.111,.206,.142],[-.138,.104,.122]];
    const opening=rim.map(([x,y,z])=>[x*.81,.108+(y-.108)*.75,z-.021]);
    const lining=opening.map(([x,y,z])=>[x*.95,y,z-.037]);
    const rear=rim.map(([x,y])=>[x*1.01,y+.011,-.068]);
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length;
      S.quad(rim[i],rim[j],opening[j],opening[i],moss,L_CLOTH,.94);
      S.quad(opening[i],opening[j],lining[j],lining[i],shade,L_CLOTH,.98);
      S.tri(lining[i],lining[j],[0,.118,-.075],shade,L_CLOTH,.98);
      S.quad(rear[i],rear[j],rim[j],rim[i],i===4?moss:pine,L_CLOTH,.94);
      S.tri(rear[j],rear[i],[.014,.124,-.173],pine,L_CLOTH,.96);
    }
  },4,{rad:.17});
  k.torso=new PartBatch(S=>{
    S.box(.32,.286,.22,0,.268,0,rawhide,hide);
    S.loft([[.315,.223,.15],[.369,.21,.151],[.422,.117,.105]],8,pine,cloth);
    S.seg([-.131,.405,.119],[.108,.14,.121],.023,.026,tan,{n:4});
    S.loft([[.362,.133,.125,.008],[.403,.156,.147],[.452,.111,.105]],8,shade,cloth);
    S.quad([-.123,.402,.103],[-.048,.328,.147],[.123,.395,.103],[.071,.422,.12],pine,L_CLOTH,.96);
    // Two unequal tails leave room for the quiver and keep the archer's hands clear.
    for(const s of [-1,1]){
      const a=[s*.032,.386,-.132], b=[s*.19,.365,-.094], c=[s*.221,.002,-.178],
        d=[s*.089,s<0?-.09:-.045,-.188];
      S.quad(a,b,c,d,pine,L_CLOTH,.94); S.quad(d,c,b,a,shade,L_CLOTH,.96);
    }
    S.seg([.063,.09,-.205],[-.179,.445,-.18],.05,.068,rawhide,wood);
    S.seg([-.155,.409,-.183],[-.181,.448,-.18],.07,.07,tan,wood);
    for(let i=0;i<3;i++){
      const x=-.295+.044*i,y=.621+(i%2)*.04,z=-.176-.012*i;
      S.seg([-.192+.016*i,.43,-.18],[x,y,z],.006,.006,tan,wood);
      S.add(gOct(),{p:[x,y-.017,z],s:[.018,.048,.012],r:[0,0,.27-.12*i],c:ember});
    }
  },4,{rad:.22});
  k.torso.geo.translate(0,-k.waistHeight,0);
  k.uArm=new PartBatch(S=>{S.seg([0,.026,0],[0,-.237,0],.081,.057,pine,{...cloth,n:7});},8,{rad:.09});
  k.lArm=new PartBatch(S=>{
    S.seg([0,.009,0],[0,-.218,0],.063,.048,rawhide,wood);
    S.cyl(.062,.023,0,-.05,0,tan,{n:6}); S.box(.081,.086,.08,0,-.244,0,skin,hide);
  },8,{rad:.09});
  return k;
}
registerSoldier({
  armorTraining:['light','cloth'],
  id:'hero-ranger', hero:true, heroOrder:5, name:'林恩 · 游侠', enName:'Linn · Ranger', motion:HUMANOID.ranger, attackPose:'bow',
  profile:{
    zh:{role:'远程弓手 · 烬羽连射',story:'林恩曾是灰林里的巡路人。镇上看不见烽火台的那些雨夜，守门人就靠她射过树梢的一支火箭辨认归路。',
      traits:'用弓对付地面和空中敌人，平时随机射出普通箭或火焰箭。担任队长时，每 5 秒触发「烬羽连射」：接下来 3 秒射速变为 3 倍，每一箭都是火焰箭。'},
    'zh-TW':{role:'遠程弓手 · 燼羽連射',story:'林恩曾是灰林裡的巡路人。鎮上看不見烽火臺的那些雨夜，守門人就靠她射過樹梢的一支火箭辨認歸路。',
      traits:'用弓對付地面和空中敵人，平時隨機射出普通箭或火焰箭。擔任隊長時，每 5 秒觸發「燼羽連射」：接下來 3 秒射速變為 3 倍，每一箭都是火焰箭。'},
    en:{role:'Archer · Ember Volley',story:'Linn used to patrol the ash woods. On wet nights when the watch could no longer see the beacon, one burning arrow above the treetops showed them the way home.',
      traits:'Linn draws a plain or flaming arrow at random against ground and flying foes. As captain, every 5 seconds Ember Volley triples her fire rate for 3 seconds and sets every arrow alight.'},
  },
  portraitGrid:['.....offo....','....oFFFfo...','...oFffFFfo..','..oFfbbofFfo.','..ofBobBbfFo.',
    '...fBbbBffo.E','...offffFo.eW','..oFFGFFfowW.','.oFFfwFffoW..','.ofwwFFFfoW..'],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:255, attackPower:20, moveSpeed:3.4, rangedSpeed:1.625, physicalResist:.05, magicResist:.05, slowResist:.15, regenFlat:40.8 },
  atkT:1,rad:.29,mass:6,hitH:.98,scale:1.09,
  captainPassive:HERO_TRAIT.periodicWindow({clock:'volleyClock',period:5,duration:3,rate:3,apply(h,active){
    h.volleyActive=active; h.shotRate=active ? this.rate : 1;
    if (!h.volleyActive) h.fieldAmmo ??= h.def.basicAttack.pickFieldAmmo();
  }}),
  basicAttack:{kind:'bow',range:9.25,air:true,continuousBow:true,
    field:{school:"physical",flame:false,light:0,emberRate:0}, fireArrow:{school:"magic",flame:true,light:0,emberRate:8,effect:'fire-arrow'},
    pickFieldAmmo(){return rnd()<.5 ? this.field : this.fireArrow;},
    fire(h,m,weapon){
      shootArrow(h.x+Math.sin(h.yaw)*.32,h.y+1.04*h.scale,h.z+Math.cos(h.yaw)*.32,m,h.dmg,null,
        h.volleyActive ? weapon.fireArrow : (h.fieldAmmo ?? weapon.pickFieldAmmo()));
      if (!h.volleyActive) h.fieldAmmo=null;
      sfx('bow',h.x,h.z,h.volleyActive ? .37 : .55,rnd());
    }},
  initKit(){ensureFieldArrows(); rangerKit=buildRangerKit();},
  model(e,rig=rigHumanoid){e.bow=true; e.nockedArrow=e.volleyActive || e.fieldAmmo?.flame ? KIT.arrow : KIT.fieldArrow; return rig(rangerKit,SPEC.foot,e);},
});
