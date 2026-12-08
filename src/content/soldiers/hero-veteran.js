// The Veteran wears plain campaign gear. Share infantry limbs, blade, bow and arrow batches;
// only his face and quilted coat/quiver need new geometry, and only for the deployed hero.
let veteranKit;
function buildVeteranKit() {
  const k={...KIT.foot}, wool=C(0x64634d), mantle=C(0x656746), fold=C(0x4d4e36), rawhide=C(0x664733),
    hair=C(0x645448), grey=C(0xa29787), skin=C(0xc69b78), iron=C(0x717779), linen=C(0xdbcfaf);
  const cloth={l:L_CLOTH,rough:.97}, hide={rough:.91}, steel={l:L_METAL,rough:.74};
  k.head=new PartBatch(S=>{
    S.loft([[.031,.062,.063,.023],[.094,.102,.092,.018],[.165,.103,.094,.013],[.21,.075,.065,-.003]],8,skin);
    // Receding temples and a low hairline at the nape, not a level band around the head.
    const n=10, ring=(rx,rz,z,yAt)=>Array.from({length:n},(_,i)=>{
      const a=i*TAU/n; return [rx*Math.sin(a),yAt(a),z+rz*Math.cos(a)];
    });
    const edge=ring(.109,.103,-.001,a=>.147+.055*Math.cos(a)+.012*Math.sin(3*a));
    const roots=edge.map(([x,y,z])=>[x*.77,y+.012,z*.77]);
    const swept=ring(.096,.091,-.009,a=>.213+.01*Math.sin(a));
    for(let i=0;i<n;i++){
      const j=(i+1)%n,col=i===2 || i===7?grey:hair;
      S.quad(roots[i],roots[j],edge[j],edge[i],hair,L_PLAIN,.94);
      S.quad(edge[i],edge[j],swept[j],swept[i],col,L_PLAIN,.94);
      S.tri(swept[i],swept[j],[-.025,.254,-.024],hair,L_PLAIN,.94);
    }
    S.loft([[.021,.052,.046,.043],[.047,.087,.069,.041],[.078,.099,.061,.046]],8,grey);
    for(const s of [-1,1]) {
      S.seg([s*.084,.191,.034],[s*.093,.104,.044],.026,.016,grey,{n:5});
      addInsetEye(S,s*.046,.141,.107,.023,.008,linen,COL.woodD);
      S.ico(.024,s*.10,.125,-.002,skin,{d:0,sc:[.58,1,.67]});
      S.seg([s*.022,.154,.115],[s*.078,.164,.088],.011,.013,hair,{n:5});
      S.seg([s*.008,.091,.126],[s*.064,.071,.109],.012,.011,grey,{n:5});
    }
    S.seg([0,.148,.106],[0,.103,.132],.014,.023,skin,{n:5});
  },4,{rad:.14});
  k.torso=new PartBatch(S=>{
    S.box(.327,.28,.222,0,.27,0,wool,cloth);
    // A short blanket rolled round the neck, with one corner turned out over the strap.
    S.loft([[.299,.202,.143],[.361,.243,.165],[.421,.152,.121]],9,mantle,cloth);
    S.loft([[.38,.155,.132],[.403,.168,.141],[.45,.114,.108]],8,fold,cloth);
    S.quad([-.177,.361,.1],[-.106,.293,.152],[.116,.382,.133],[.072,.41,.136],mantle,L_CLOTH,.97);
    S.seg([-.136,.358,.14],[.12,.15,.124],.027,.028,rawhide,{n:4});
    S.box(.042,.036,.02,.03,.243,.148,iron,steel);
    S.seg([-.112,.14,-.134],[.13,.46,-.158],.054,.072,rawhide,{l:L_WOOD,n:7});
    for(let i=0;i<3;i++) {
      const x=.102+i*.023,y=.53+(i%2)*.034;
      S.seg([x-.05,.43,-.15],[x+.018,y,-.16],.007,.007,rawhide,{n:4});
      S.box(.019,.052,.015,x+.012,y-.004,-.16,linen,{r:[0,0,-.48]});
    }
    // A worn empty scabbard, rather than a second blade dangling from the sword hand.
    S.seg([-.155,.18,.015],[-.198,-.22,-.13],.034,.026,rawhide,{n:5});
  },4,{rad:.22});
  k.torso.geo.translate(0,-k.waistHeight,0);
  return k;
}
registerSoldier({
  armorTraining:['heavy','light'],
  id:'hero-veteran',hero:true,heroOrder:4,name:'老兵',enName:'The Veteran',motion:HUMANOID.veteran,attackPose:'melee',
  profile:{
    zh:{role:'剑与弓 · 真名不详',story:'没人知道老兵的真名。他只是个没有过人天赋的普通人，唯一的优势是在一场场战斗中积攒下来的经验。',
      traits:'没有特殊能力，但体格强健、剑击有力，综合基础属性出众。弓术讲求稳准，射速较慢。他用剑迎击近身的地面敌人，用弓对付远处或空中的敌人。'},
    'zh-TW':{role:'劍與弓 · 真名不詳',story:'沒人知道老兵的真名。他只是個沒有過人天賦的普通人，唯一的優勢是在一場場戰鬥中累積下來的經驗。',
      traits:'沒有特殊能力，但體格強健、劍擊有力，綜合基礎屬性出眾。弓術講求穩準，射速較慢。他用劍迎擊近身的地面敵人，用弓對付遠處或空中的敵人。'},
    en:{role:'Sword and bow · Name unknown',story:'No one knows the Veteran’s real name. He is an ordinary man with no special gifts. His only advantage is the experience he has earned, battle after battle.',
      traits:'No special abilities, but exceptional overall fundamentals: he is tough and hits hard. His bow shots are deliberate and slow. He uses a sword against nearby ground enemies and a bow against distant or flying foes.'},
  },
  portraitGrid:['....obbbbo...','...obSSSSbo..','...obBbBbo.W.','...oBoBobo..W','...oBBbbbo..W','...obSbbbo..W','....owwwo...W','..ossbwkkbo.W','.ossswssksoW.','.osswsssksoW.'],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:520, attackPower:46, moveSpeed:3.2, rangedSpeed:.5, physicalResist:.25, magicResist:.22, slowResist:.25, regenFlat:93.6 },
  atkT:.52,reach:.42,rad:.33,mass:11,hitH:.98,scale:1.1,
  basicAttack:{kind:'bow',range:7.6,air:true,interval:.8,sidearm:{range:2},fire(h,m){
    shootArrow(h.x+Math.sin(h.yaw)*.32,h.y+1.04*h.scale,h.z+Math.cos(h.yaw)*.32,m,h.dmg,null,PLAIN_ARROW);
    sfx('bow',h.x,h.z,.62,rnd());
  }},
  initKit(){ensureFieldArrows(); veteranKit=buildVeteranKit();},
  model(e,rig=rigHumanoid){
    e.bow=e.weaponMode==='bow'; e.nockedArrow=KIT.fieldArrow; e.weapon=e.bow?null:KIT.item.blade;
    return rig(veteranKit,SPEC.foot,e);
  },
});
