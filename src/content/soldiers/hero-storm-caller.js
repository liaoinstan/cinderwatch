// 伊瑟 · 引雷使。晶体和铜叉在同一法杖批次中，不为随身装备占用动态灯名额。
const STORM_CALLER_RIG = { ...SPEC.foot, hip: .61, shX: .25, stride: .51 };
let stormCallerKit;

function buildStormCallerKit() {
  const ivory=C(0xf1e9d8), pearl=C(0xe2e6e4), linen=C(0xd5ccb9), slate=C(0x9ca9ac);
  const pewter=C(0x889196), leather=C(0x625449), wood=C(0xc4b69c), trim=C(0xb48d58), crystal=C(0x3da9e9);
  const cloth={l:L_CLOTH,rough:.94,jit:.012,uvs:.85}, metal={l:L_METAL,rough:.4,jit:0};
  const part=(build,rad,limb=false)=>new PartBatch(build,limb?8:4,{rad});
  function gem(S,x,y,z,width,height) {
    S.add(gOct(),{p:[x,y,z],s:[width,height,width],c:crystal,emis:.46,rough:.18,jit:0});
  }
  // Tailor the outer robe around the hips. The open front reveals the moving inner
  // tunic and boots; the folds and cape are baked into existing joints, not cloth sims.
  function skirt(S) {
    const steps=14;
    const ring=hem=>Array.from({length:steps+1},(_,n)=>{
      const gap=hem ? .29 : .04, a=gap+(TAU-2*gap)*n/steps, pleat=n%2 ? .91 : 1;
      return [Math.sin(a)*(hem ? .274 : .166)*pleat, hem ? -.47+.044*Math.cos(a) : .035,
        Math.cos(a)*(hem ? .202 : .121)*pleat];
    });
    const waist=ring(false), hem=ring(true);
    for(let i=0;i<steps;i++) S.quad(waist[i],hem[i],hem[i+1],waist[i+1],i%2?ivory:linen,L_PLAIN,.94,cloth);
  }
  function hat(S) {
    // The tilted tip and crown share the same ring, so the bend has no visible cut.
    const ring=(x,y,z,rx,rz)=>Array.from({length:9},(_,i)=>[x+rx*Math.sin(i*TAU/9),y,z+rz*Math.cos(i*TAU/9)]);
    const brim=ring(0,.222,0,.144,.136), bend=ring(-.018,.375,-.02,.074,.072), tip=[-.134,.45,-.079];
    for(let i=0;i<9;i++){
      const j=(i+1)%9;
      S.quad(brim[i],brim[j],bend[j],bend[i],ivory,L_PLAIN,.94,cloth);
      S.tri(bend[i],bend[j],tip,pearl,L_PLAIN,.94,cloth);
    }
  }
  function cloak(S) {
    // Alternating ridges and valleys run from the shoulders to the long back hem.
    const neck=[[.021,.385,.134],[.126,.413,.097],[.18,.42,.025],[.17,.411,-.058],[.09,.416,-.109],[0,.416,-.128]];
    const shoulder=[[.072,.30,.158],[.195,.287,.126],[.265,.284,.025],[.245,.291,-.103],[.15,.287,-.142],[0,.285,-.176]];
    const hem=[[.186,-.082,.158],[.254,-.16,.072],[.286,-.267,-.076],[.273,-.38,-.24],[.146,-.435,-.192],[0,-.47,-.292]];
    const border=hem.map((p,i)=>p.map((v,k)=>v+(shoulder[i][k]-v)*.038));
    for(const side of [-1,1]) {
      const rows=[neck,shoulder,border,hem].map(row=>row.map(([x,y,z])=>[x*side,y,z]));
      for(let j=0;j<rows.length-1;j++) for(let i=0;i<5;i++) {
        let a=rows[j][i], b=rows[j+1][i], c=rows[j+1][i+1], d=rows[j][i+1];
        if(side<0) [a,b,c,d]=[d,c,b,a];
        S.quad(a,b,c,d,j===2?slate:i%2?pearl:ivory,L_PLAIN,.93,cloth);
        S.quad(d,c,b,a,slate,L_CLOTH,.96,cloth);
      }
    }
  }
  const rig={
    pelvis:part(S=>{
      skirt(S); S.cyl(.179,.045,0,.032,0,leather,{...cloth,n:10,rz:.135});
      S.box(.049,.043,.026,0,.032,.135,trim,metal);
    },.22),
    waist:part(S=>{S.cyl(.158,.19,0,.078,0,linen,{...cloth,n:8,rz:.121});},.15),
    torso:part(S=>{
      S.box(.32,.301,.224,0,.267,0,linen,cloth); cloak(S);
      for(const side of [-1,1]) S.seg([side*.117,.402,.095],[side*.022,.365,.143],.012,.009,trim,{...metal,n:5});
      gem(S,0,.363,.15,.027,.042);
    },.26),
    head:part(S=>{
      S.box(.183,.19,.166,0,.123,.014,COL.skin,{});
      for(const side of [-1,1]){
        S.box(.035,.014,.016,side*.045,.145,.103,leather,{});
        S.seg([side*.091,.203,-.028],[side*.116,-.043,.045],.044,.024,pearl,{n:5});
      }
      S.ico(.119,0,.105,-.075,pewter,{d:1,sc:[.94,1.46,.56]});
      S.cyl(.234,.033,0,.222,0,linen,{...cloth,n:9,rz:.209,r:[-.06,.12,.08]});
      hat(S);
      S.cyl(.138,.022,-.004,.251,-.004,slate,{...cloth,n:8});
    },.22),
    uArm:part(S=>{S.seg([0,.026,0],[0,-.264,0],.084,.074,ivory,{...cloth,n:7});},.10,true),
    lArm:part(S=>{
      S.seg([0,.012,0],[0,-.211,0],.074,.104,pearl,{...cloth,n:7});
      S.cyl(.104,.021,0,-.207,0,linen,{...cloth,n:7}); S.box(.083,.102,.081,0,-.245,0,COL.skin,{});
    },.10,true),
    uLeg:part(S=>{S.seg([0,.016,0],[0,-.31,0],.091,.098,linen,{...cloth,n:7});},.11,true),
    lLeg:part(S=>{S.seg([0,.018,0],[0,-.176,0],.098,.104,linen,{...cloth,n:7});
      S.seg([0,-.15,0],[0,-.285,0],.069,.052,leather,{n:6});},.10,true),
    boot:KIT.foot.boot,
  };
  finishHumanoidKit(rig,.145);
  const staff=part(S=>{
    S.seg([0,-.44,0],[0,.62,0],.030,.025,wood,{l:L_WOOD,n:7});
    for(const y of [-.42,-.086,.065,.61]) S.cyl(.037,.035,0,y,0,trim,{...metal,n:7});
    // Three lightning rods cradle the floating crystal; the central core is the emitter.
    for(let i=0;i<3;i++){
      const a=i*TAU/3, x=Math.cos(a),z=Math.sin(a);
      S.seg([.023*x,.60,.023*z],[.108*x,.77,.108*z],.027,.024,trim,{...metal,n:5});
      S.seg([.108*x,.77,.108*z],[.083*x,.96,.083*z],.024,.007,pearl,{...metal,n:5});
    }
    gem(S,0,.87,0,.068,.144);
  },.27);
  return {rig,staff};
}

registerSoldier({
  id:'hero-storm-caller', hero:true, heroOrder:2, name:'伊瑟 · 引雷使', enName:'Ise · Stormcaller',
  motion:HUMANOID.staffHero, attackPose:'spell',
  profile: {
    'zh': { role: '远程法师 · 连锁闪电',
      story: '伊瑟曾在界碑镇的尖塔上记录每一场雷暴。离开尖塔那天，她把一根引雷铜针嵌进手杖，披上白袍走下了石阶。',
      traits: '连锁闪电可攻击地面和空中敌人。每次施法最多命中 4 个不同目标，每跳保留上一击 75% 的伤害。' },
    'zh-TW': { role: '遠程法師 · 連鎖閃電',
      story: '伊瑟曾在界碑鎮的尖塔上記錄每一場雷暴。離開尖塔那天，她把一根引雷銅針嵌進手杖，披上白袍走下了石階。',
      traits: '連鎖閃電可攻擊地面和空中敵人。每次施法最多命中 4 個不同目標，每跳保留上一擊 75% 的傷害。' },
    'en': { role: 'Ranged mage · Chain lightning',
      story: 'Ise kept a record of every storm from the town spire. On her last morning there, she set a copper lightning rod into her staff, drew her white cloak around her, and descended the steps.',
      traits: 'Chain lightning strikes up to four different enemies on the ground or in the air. Each jump deals 75% of the previous hit’s damage.' },
  },
  portraitGrid:[
    '...ob........','....oBb......','....oBBbo....','...oBBBSbo...','..oSbBBbSbo..',
    '.oBBBBBBBbbo.','...SBobSo....','...SBBbSo..C.','...SobbSo.cCc',
    '..oBBCBBbo.G.','.oBBbBbBSboW.','.oBbbSbBSboW.',
  ],
  stats: { maxHp:265, attackPower:36, moveSpeed:3.05, magicResist:.20, slowResist:.10, regen:.16 },
  rad:.30, mass:7, hitH:.98, scale:1.08,
  basicAttack:{kind:'spell',castTime:1.6,cooldown:0,range:6.4, air:true, maxTargets:4, jumpRange:3, falloff:.75,
    fire(hero,target,spell){fireHeroChain(hero,target,spell);}},
  initKit(){stormCallerKit=buildStormCallerKit();},
  model(e,rig=rigHumanoid){e.weapon=stormCallerKit.staff;return rig(stormCallerKit.rig,STORM_CALLER_RIG,e);},
});
