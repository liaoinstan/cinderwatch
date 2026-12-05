// The Veteran wears plain campaign gear. Share infantry limbs, blade, bow and arrow batches;
// only his face and quilted coat/quiver need new geometry, and only for the deployed hero.
let veteranKit;
function buildVeteranKit() {
  const k={...KIT.foot}, wool=C(0x64634d), mantle=C(0x727b60), rawhide=C(0x664733),
    grey=C(0xb5a996), skin=C(0xc69b78), iron=C(0x717779), linen=C(0xdbcfaf);
  const cloth={l:L_CLOTH,rough:.97}, hide={rough:.91}, steel={l:L_METAL,rough:.74};
  k.head=new PartBatch(S=>{
    S.box(.19,.19,.17,0,.117,.01,skin,hide);
    S.box(.194,.068,.174,0,.194,-.003,grey,cloth);
    S.box(.193,.109,.046,0,.145,-.075,grey,hide);
    for(const s of [-1,1]) {
      S.box(.031,.017,.014,s*.047,.14,.098,COL.black,hide);
      S.box(.047,.013,.019,s*.049,.157,.098,grey,{r:[0,0,s*.11]});
    }
    S.box(.116,.019,.021,0,.085,.096,grey,hide);
    S.box(.031,.037,.029,0,.109,.099,skin,hide);
  },4,{rad:.14});
  k.torso=new PartBatch(S=>{
    S.box(.327,.28,.222,0,.27,0,wool,cloth);
    S.box(.373,.074,.244,0,.394,0,mantle,cloth);
    S.seg([-.132,.405,.12],[.12,.15,.124],.028,.03,rawhide,{n:4});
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
  id:'hero-veteran',hero:true,heroOrder:4,name:'老兵',enName:'The Veteran',motion:HUMANOID.veteran,attackPose:'melee',
  profile:{
    zh:{role:'剑与弓 · 真名不详',story:'没人知道老兵的真名。他只是个没有过人天赋的普通人，唯一的优势是在一场场战斗中积攒下来的经验。',
      traits:'没有特殊能力，但生命、单次伤害和移速都高于其他英雄。他用剑迎击近身的地面敌人，用弓对付远处或空中的敌人。'},
    'zh-TW':{role:'劍與弓 · 真名不詳',story:'沒人知道老兵的真名。他只是個沒有過人天賦的普通人，唯一的優勢是在一場場戰鬥中累積下來的經驗。',
      traits:'沒有特殊能力，但生命、單次傷害和移速都高於其他英雄。他用劍迎擊近身的地面敵人，用弓對付遠處或空中的敵人。'},
    en:{role:'Sword and bow · Name unknown',story:'No one knows the Veteran’s real name. He is an ordinary man with no special gifts. His only advantage is the experience he has earned, battle after battle.',
      traits:'No special abilities, but his health, damage per hit, and movement speed are higher than any other hero’s. He uses a sword against nearby ground enemies and a bow against distant or flying foes.'},
  },
  portraitGrid:['....obbbbo...','...obSSSSbo..','...obBbBbo.W.','...oBoBobo..W','...oBBbbbo..W','...obSbbbo..W','....owwwo...W','..ossbwkkbo.W','.ossswssksoW.','.osswsssksoW.'],
  hp:520,dmg:46,spd:3.6,atkT:.52,reach:.42,rad:.33,mass:11,hitH:.98,scale:1.1,
  ranged:{range:7.6,air:true,interval:1.6,sidearm:{range:2},fire(h,m){
    shootArrow(h.x+Math.sin(h.yaw)*.32,h.y+1.04*h.scale,h.z+Math.cos(h.yaw)*.32,m,h.dmg,null);
    sfx('bow',h.x,h.z,.62,rnd());
  }},
  initKit(){veteranKit=buildVeteranKit();},
  model(e,rig=rigHumanoid){
    e.bow=e.weaponMode==='bow'; e.weapon=e.bow?null:KIT.item.blade;
    return rig(veteranKit,SPEC.foot,e);
  },
});
