// 湖谷镇：局部原点是地面中心，建筑正面朝 +Z。静态 Soup 道具，不创建逐帧更新或独立灯光。
{
  // radius 是原尺寸的植被避让半径，不是道路碰撞体。颜色在造型时读取，以沿用当前生态的石木色。
  const prop = (displayName, placementRadius, build, walkSolids) => Object.assign(build, { displayName, placementRadius, walkSolids });
  // Ground footprints [local center X, local center Z, half width, half depth].
  // Clearance under the arch is deliberately not a solid footprint.
  const gateTowerX = 2.34, towerBase = 1.68;
  const lime = C(0xd6bea0), tile = C(0x995044), copper = C(0x548985), honey = C(0xffbd62);
  function box(S, w,h,d, x,y,z, col, layer, rot) {
    S.box(w,h,d,x,y,z,col,{ l:layer, r:rot });
  }
  function beam(S, a,b, radius, col = COL.woodD) { S.seg(a,b,radius,radius,col,{ n:4, l:L_WOOD }); }
  // Ridge along X. Two closed gables and two roof boards, also readable from the back.
  function roof(S, x,y,z, w,d,rise, col, layer = L_SLATE) {
    const run = d / 2, angle = Math.atan2(rise,run);
    for (const side of [-1,1]) {
      box(S,w,.13,Math.hypot(run,rise)+.06,x,y+rise/2,z+side*run/2,col,layer,[side*angle,0,0]);
      const gx = x + side*(w/2-.12), lo = [gx,y,z-side*run], hi = [gx,y,z+side*run];
      S.tri(lo,[gx,y+rise,z],hi,COL.wood,L_WOOD,.92);
    }
    box(S,w+.06,.13,.15,x,y+rise,z,COL.woodD,L_WOOD);
  }
  function windowLight(S,x,y,z) {
    box(S,.48,.57,.10,x,y,z,COL.woodD,L_WOOD);
    S.box(.35,.43,.06,x,y,z+.05,honey,{emis:.28,jit:0});
    box(S,.055,.44,.07,x,y,z+.08,COL.woodD,L_WOOD);
  }
  function lodge(S,x,z,w,d,h,col) {
    box(S,w+.14,.42,d+.14,x,.10,z,COL.stone,L_MASON);
    box(S,w,h,d,x,.29+h/2,z,lime,L_MASON);
    for (const side of [-1,1]) {
      for (const end of [-1,1]) box(S,.13,h,.13,x+side*w/2,.29+h/2,z+end*d/2,COL.woodD,L_WOOD);
      box(S,w+.11,.10,.08,x,.29+h*.72,z+side*d/2,COL.wood,L_WOOD);
    }
    box(S,.57,1.02,.11,x,.80,z+d/2,COL.woodD,L_WOOD);
    for (const side of [-1,1]) windowLight(S,x+side*w*.32,.29+h*.56,z+d/2);
    roof(S,x,.29+h,z,w+.42,d+.38,d*.38,col);
  }
  function pennant(S,x,z,y,h,rng) {
    beam(S,[x,y,z],[x,y+h,z],.045);
    beam(S,[x-.04,y+h-.05,z],[x+.73,y+h-.05,z],.028);
    clothPanel(S,{x0:x+.06,x1:x+.70,yTop:y+h-.06,len:.72,z,col:copper,col2:COL.gold,rng,rag:0,nx:4,ny:4});
  }
  function battlement(S,x,z,h) {
    box(S,towerBase,h+.13,towerBase,x,h/2-.065,z,COL.stone,L_MASON);
    box(S,1.84,.19,1.84,x,h,z,COL.stoneL,L_MASON);
    for (const dx of [-.66,.66]) for (const dz of [-.66,.66]) box(S,.40,.50,.40,x+dx,h+.28,z+dz,COL.stoneL,L_MASON);
    for (const side of [-1,1]) box(S,.12,.56,.04,x,h*.64,z+side*.85,COL.black,L_PLAIN);
  }
  // A semicircle of individual through-stones; leave the passage actually open on both sides.
  function arch(S,r,y,depth) {
    for (let i=0;i<9;i++) {
      const a=i*PI/9, b=(i+1)*PI/9, outer=r+(i===4?.44:.34);
      const pt=(rad,t,z)=>[rad*Math.cos(t),y+rad*Math.sin(t),z];
      const face=z=>[pt(r,a,z),pt(outer,a,z),pt(outer,b,z),pt(r,b,z)];
      const f=face(depth/2), k=face(-depth/2), col=i%2?COL.stoneL:lime;
      S.quad(...f,col,L_MASON,.9); S.quad(k[3],k[2],k[1],k[0],col,L_MASON,.9);
      for (let j=0;j<4;j++) { const n=(j+1)%4; S.quad(f[n],f[j],k[j],k[n],col,L_MASON,.9); }
    }
  }

  registerProps({
    valeBellHall: prop('谷镇议事钟楼',3.1,(S,rng) => {
      lodge(S,-.42,.0,3.4,2.25,1.83,tile);
      const x=1.35,z=-.27;
      box(S,1.38,3.0,1.38,x,1.45,z,COL.stone,L_MASON);
      box(S,1.56,.17,1.56,x,2.97,z,COL.stoneL,L_MASON);
      for (const dx of [-.57,.57]) for (const dz of [-.57,.57]) box(S,.14,1.15,.14,x+dx,3.53,z+dz,COL.woodD,L_WOOD);
      beam(S,[x-.61,3.96,z],[x+.61,3.96,z],.085);
      S.cyl(.32,.46,x,3.67,z,COL.brass,{n:10,rt:.52,l:L_METAL});
      S.cyl(.36,.07,x,3.44,z,COL.gold,{n:10,l:L_METAL}); S.ico(.09,x,3.36,z,COL.iron,{d:0});
      S.cone(1.18,.95,x,4.54,z,copper,{n:4,l:L_METAL,r:[0,PI/4,0]});
      pennant(S,x,z,4.96,.86,rng);
    }),
    valeWatermill: prop('河湾水磨坊',3.1,(S,rng) => {
      lodge(S,-.40,0,2.78,2.1,1.63,COL.slate);
      const x=1.47,y=1.07,z=.02,r=1.13;
      S.seg([.90,y,z],[x+.35,y,z],.115,.115,COL.iron,{n:8,l:L_METAL});
      // Both rims face the river (+X); broad scoops and spokes read at battle-camera scale.
      for (const side of [-1,1]) S.add(gTorus(12,.075,4),{s:r,p:[x+side*.22,y,z],r:[0,HPI,0],c:COL.woodD,l:L_WOOD});
      for (let i=0;i<12;i++) {
        const a=i*TAU/12, dy=Math.cos(a),dz=Math.sin(a);
        box(S,.63,.10,.32,x,y+r*dy,z+r*dz,COL.woodL,L_WOOD,[a,0,0]);
        if (!(i%2)) beam(S,[x,y,z],[x,y+dy*r,z+dz*r],.075,COL.wood);
      }
      PROP.barrel(S,-1.52,0,1.36,.94,rng);
    }),
    valeFerry: prop('系舟渡口',3.4,(S,rng) => {
      // Place on the bank, +Z pointing into the lake; piles extend below the deck.
      for (let i=0;i<13;i++) box(S,1.78,.13,.25,-.46,.34,-1.65+i*.26,COL.woodL,L_WOOD);
      for (const x of [-1.24,.32]) for (const z of [-1.65,-.12,1.55]) S.cyl(.105,1.52,x,-.04,z,COL.woodD,{n:7,l:L_WOOD});
      beam(S,[-1.24,.67,-1.65],[-1.24,.67,1.55],.05);
      PROP.crate(S,-.85,.41,-1.30,.45,rng);
      const x=1.03; // Open clinker skiff, taper the bow and stern. Three transverse thwarts.
      for (const side of [-1,1]) {
        const stations=[[-1.35,.04,.51],[-.82,.40,.37],[.67,.44,.37],[1.40,.06,.54]];
        for (let i=1;i<stations.length;i++) {
          const [za,wa,ha]=stations[i-1], [zb,wb,hb]=stations[i];
          const p=[x,0,za], q=[x,0,zb], a=[x+side*wa,ha,za], b=[x+side*wb,hb,zb];
          S.quad(p,a,b,q,COL.wood,L_WOOD,.92); S.quad(q,b,a,p,COL.wood,L_WOOD,.92);
          beam(S,a,b,.045,COL.woodL);
        }
      }
      for (const z of [-.64,.04,.64]) box(S,.76,.065,.16,x,.30,z,COL.woodL,L_WOOD);
      beam(S,[.32,.68,1.55],[x,.54,1.40],.027,COL.rope);
    }),
    valeFishMarket: prop('湖鱼集市',2.6,(S,rng) => {
      for (const x of [-1.24,1.24]) for (const z of [-.70,.70]) beam(S,[x,-.05,z],[x,z<0?2.10:1.82,z],.074);
      // Alternating sailcloth strips and a scalloped valance instead of a house roof.
      for (let i=0;i<7;i++) {
        const x=(i-3)*.42, col=i%2?lime:copper;
        box(S,.423,.07,1.83,x,1.98,0,col,L_CLOTH,[.20,0,0]);
        box(S,.418,.18,.055,x,1.72,.88,col,L_CLOTH);
      }
      box(S,2.68,.78,.79,0,.39,.23,COL.wood,L_WOOD); box(S,2.84,.13,.93,0,.83,.23,COL.woodL,L_WOOD);
      for (const x of [-.83,-.22,.42]) {
        S.ico(.24,x,.99,.23,COL.steel,{d:0,sc:[1,.34,.55]}); S.cone(.12,.21,x+.26,.99,.23,copper,{n:3,r:[0,0,HPI]});
      }
      PROP.barrel(S,1.57,0,-.38,1.05,rng);
    }),
    valeWall: prop('谷口城墙 · 直段',2.2,S => {
      // Four units along X, including coping. Put straight modules 4 units apart.
      box(S,4,1.8,.74,0,.78,0,COL.stone,L_MASON); box(S,4,.19,.90,0,1.72,0,COL.stoneL,L_MASON);
      for (const x of [-1.5,-.5,.5,1.5]) box(S,.55,.42,.78,x,1.99,0,COL.stoneL,L_MASON);
      for (const x of [-1,1]) box(S,.29,1.64,.94,x,.76,0,COL.stoneD,L_MASON);
    }, [[0, 0, 2, .47]]),
    valeCornerTower: prop('谷口城墙 · 角楼',1.5,S => {
      battlement(S,0,0,2.84);
      box(S,.62,.88,.08,0,.45,.86,COL.woodD,L_WOOD);
    }, [[0, 0, towerBase / 2, .90]]),
    valeGate: prop('谷口双塔关门',3.5,(S,rng) => {
      for (const x of [-gateTowerX, gateTowerX]) battlement(S,x,0,3.02);
      arch(S,1.50,1.31,1.12);
      box(S,3.18,.19,1.31,0,3.15,0,COL.stoneD,L_MASON);
      for (const x of [-1.15,-.58,0,.58,1.15]) box(S,.31,.33,.42,x,3.37,.43,COL.stoneL,L_MASON);
      pennant(S,-gateTowerX,0,3.05,1.66,rng);
    }, [-gateTowerX, gateTowerX].map(x => [x, 0, towerBase / 2, .86])),
    valeHerbGarden: prop('花廊药圃',2.9,S => {
      box(S,3.5,.18,2.95,0,.03,0,COL.stone,L_MASON);
      for (const x of [-1.08,1.08]) {
        box(S,1.03,.28,2.48,x,.22,0,COL.stoneL,L_MASON); box(S,.85,.10,2.29,x,.37,0,COL.earthD,L_DIRT);
        for (let i=0;i<5;i++) {
          const z=(i-2)*.43; S.ico(.31,x,.54,z,COL.leafL,{d:0,sc:[1.19,.88,1]});
          for (const side of [-1,1]) S.ico(.11,x+side*.17,.72,z+side*.07,i%2?honey:C(0xb581b4),{d:0});
        }
      }
      for (const x of [-.64,.64]) for (const z of [.37,1.32]) beam(S,[x,.08,z],[x,1.59,z],.069);
      for (const z of [.36,.70,1.03,1.33]) box(S,1.76,.12,.13,0,1.60,z,COL.woodL,L_WOOD);
      for (let i=0;i<5;i++) S.ico(.24,-.68+i*.30,1.69,1.26-i*.16,COL.leaf,{d:0,sc:[1.35,.78,1]});
    }),
    valeFerryman: prop('守湖人提灯像',1.45,S => {
      S.cyl(1.06,.20,0,.07,0,COL.stoneD,{n:8,l:L_MASON}); S.cyl(.77,.58,0,.44,0,lime,{n:8,l:L_MASON,rt:.84});
      box(S,.37,.22,.06,0,.44,.65,COL.brass,L_METAL);
      const patina=copper;
      S.cyl(.44,1.16,0,1.29,0,patina,{n:7,rt:.59,l:L_METAL});
      S.ico(.31,0,1.92,0,patina,{d:1,sc:[1.18,.85,.76]}); S.ico(.23,0,2.32,.04,patina,{d:1,sc:[.89,1.18,.91]});
      S.cone(.32,.32,0,2.53,-.02,patina,{n:7,l:L_METAL});
      S.seg([-.24,1.98,0],[-.57,2.22,.22],.14,.085,patina); S.seg([.24,1.98,0],[.53,1.68,.13],.14,.083,patina);
      beam(S,[.35,.78,.14],[.77,2.51,.14],.050,COL.bronze); box(S,.19,.52,.08,.39,.98,.14,patina,L_METAL,[0,0,-.24]);
      beam(S,[-.57,2.22,.22],[-.57,2.05,.22],.031,COL.iron);
      S.box(.21,.28,.21,-.57,1.91,.22,honey,{emis:.46});
      for (const y of [1.75,2.06]) box(S,.29,.07,.29,-.57,y,.22,COL.bronze,L_METAL);
    }),
    valeTrailPost: prop('巡路小哨棚',2.8,(S,rng) => {
      for (const x of [-.97,.97]) for (const z of [-.69,.69]) beam(S,[x,-.10,z],[x,z<0?1.14:1.72,z],.09);
      box(S,2.38,.14,1.84,0,1.44,0,COL.thatch,L_THATCH,[-.39,0,0]);
      box(S,2.0,.96,.10,0,.49,-.69,COL.wood,L_WOOD);
      box(S,1.30,.17,.42,-.18,.43,-.21,COL.woodL,L_WOOD);
      for (const x of [-.69,.35]) box(S,.16,.44,.36,x,.20,-.21,COL.woodD,L_WOOD);
      PROP.crate(S,-1.27,0,.67,.53,rng); pennant(S,1.32,.60,0,2.35,rng);
    }),
    valeGarrison: prop('山道屯兵堡',5.2,(S,rng) => {
      box(S,6.7,.24,4.96,0,.01,0,COL.roadD,L_COBBLE);
      lodge(S,-.80,-.88,3.46,1.92,1.45,COL.slate);
      battlement(S,2.15,-1.13,2.91); pennant(S,2.15,-1.13,2.98,1.48,rng);
      for (const side of [-1,1]) {
        box(S,.42,1.18,4.65,side*3.04,.65,0,COL.stone,L_MASON);
        box(S,1.92,1.18,.42,side*2.29,.65,2.12,COL.stone,L_MASON);
        for (const z of [-1.7,-.85,0,.85,1.7]) box(S,.48,.33,.48,side*3.04,1.37,z,COL.stoneL,L_MASON);
        for (const x of [1.65,2.54]) box(S,.51,.33,.48,side*x,1.37,2.12,COL.stoneL,L_MASON);
      }
      box(S,5.95,1.18,.42,0,.65,-2.14,COL.stone,L_MASON);
      PROP.crate(S,-2.14,.13,.80,.61,rng); PROP.barrel(S,-1.54,.13,.90,.93,rng);
    }),
  });
}
