// 湖谷远景地标。与普通 props 相同：只往传入的 Soup 写几何，不创灯光、材质或独立更新循环。
{
  const landmark = (displayName, placementRadius, build) => Object.assign(build, {displayName, placementRadius});
  const cream=C(0xd6c6a4), red=C(0xa64a39), verdigris=C(0x507f79), amber=C(0xffbc54);
  const stone=(S,w,h,d,x,y,z,c=COL.stone)=>S.box(w,h,d,x,y,z,c,{l:L_MASON});
  const timber=(S,a,b,r,t=r,c=COL.woodD)=>S.seg(a,b,r,t,c,{l:L_WOOD,n:6});
  function drum(S,r0,r1,lo,hi,x,z,c,n=12,l=L_MASON) {
    S.cyl(r0,hi-lo,x,(lo+hi)/2,z,c,{n,rt:r1/r0,l});
  }
  function hoop(S,x,y,z,r,t,rotation,c) {
    S.add(gTorus(20,t/r,5),{s:r,p:[x,y,z],r:rotation,c,l:L_METAL,rough:.55});
  }
  function roots(S,rng,count,spread,height,col) {
    for(let i=0;i<count;i++) {
      const a=(i+rng.range(-.18,.18))*TAU/count, dx=Math.cos(a),dz=Math.sin(a);
      timber(S,[dx*.18,height*rng.range(.65,1),dz*.18],[dx*.83,.34,dz*.83],.31,.23,col);
      timber(S,[dx*.83,.34,dz*.83],[dx*spread,-.05,dz*spread],.23,.055,col);
    }
  }
  // One ring of exposed, irregular bedrock at water level; no substitute water plane.
  function skerry(S,rng) {
    const n=12, rim=[],foot=[],cap=[];
    for(let i=0;i<n;i++) {
      const a=i*TAU/n,k=rng.range(.88,1.08),x=Math.cos(a)*3.2*k,z=Math.sin(a)*2.45*k;
      foot.push([x*1.09,-.68,z*1.09]); rim.push([x,rng.range(.27,.56),z]); cap.push([x*.75,.94,z*.75]);
    }
    for(let i=0;i<n;i++) { const j=(i+1)%n;
      S.quad(foot[i],rim[i],rim[j],foot[j],COL.basalt,L_ROCK,.95);
      S.quad(rim[i],cap[i],cap[j],rim[j],i%3?COL.stoneD:COL.stone,L_ROCK,.93);
      S.tri([0,.94,0],cap[j],cap[i],i%4?COL.moss:COL.stone,L_ROCK,.94);
    }
  }
  // A free-standing voussoir in the XY plane; finished faces on both sides of the ruin.
  function wedge(S,x,y,z,r,R,a,b,depth,c) {
    const dz=depth/2, p=(rad,ang,side)=>[x+rad*Math.cos(ang),y+rad*Math.sin(ang),z+side*dz];
    const face=s=>[p(r,a,s),p(R,a,s),p(R,b,s),p(r,b,s)], f=face(1),k=face(-1);
    S.quad(...f,c,L_MASON,.91); S.quad(k[3],k[2],k[1],k[0],c,L_MASON,.91);
    for(let i=0;i<4;i++){const j=(i+1)%4;S.quad(f[j],f[i],k[i],k[j],c,L_MASON,.91);}
  }

  const lighthouse=landmark('白礁岛引航灯塔',4.4,(S,rng)=>{
    skerry(S,rng);
    const z=-.27; drum(S,1.34,1.23,.91,1.38,0,z,COL.stoneD);
    // Stripes are actual tapered masonry courses; the light is an emissive lens in an open cage.
    for(const [lo,hi,c] of [[1.35,3.0,cream],[3,3.55,red],[3.55,5.72,cream],[5.72,6.28,red],[6.28,7.23,cream]]) {
      const radius=y=>1.15-(y-1.35)*.071; drum(S,radius(lo),radius(hi),lo,hi,0,z,c);
    }
    stone(S,.54,.95,.12,0,1.82,z+1.13,COL.woodD);
    for(let k=0;k<3;k++) {const a=k*1.9+.45,y=2.59+1.57*k,r=1.16-(y-1.35)*.071;
      S.box(.21,.44,.07,Math.sin(a)*r,y,z+Math.cos(a)*r,COL.black,{r:[0,a,0]});}
    drum(S,.79,1.19,7.20,7.47,0,z,COL.stoneL); drum(S,1.22,1.22,7.46,7.60,0,z,COL.iron,12,L_METAL);
    for(let i=0;i<8;i++){const a=i*TAU/8,x=Math.sin(a),zz=Math.cos(a);
      S.cyl(.032,.45,x*1.13,7.81,z+zz*1.13,COL.iron,{n:5,l:L_METAL});
      S.cyl(.055,1.25,x*.69,8.20,z+zz*.69,verdigris,{n:6,l:L_METAL});}
    hoop(S,0,8.02,z,1.13,.04,[HPI,0,0],COL.iron);
    S.ico(.40,0,8.21,z,amber,{d:1,sc:[1,1.22,1],emis:1.05,jit:0});
    for(const y of [7.96,8.18,8.40]) hoop(S,0,y,z,.40,.027,[HPI,0,0],COL.brass);
    S.cone(.99,.78,0,9.13,z,verdigris,{n:8,l:L_METAL}); S.cone(.095,.52,0,9.69,z,COL.brass,{n:6,l:L_METAL});
    for(let i=0;i<5;i++) stone(S,.88,.18,.38,0,.92-i*.145,.99+i*.27,COL.stoneL);
    for(let i=0;i<7;i++) S.box(1.03,.12,.16,0,.26,2.39+i*.165,COL.woodL,{l:L_WOOD});
    for(const x of [-.43,.43]) timber(S,[x,-.68,3.30],[x,.55,3.30],.072);
  });
  // On a lake the origin is the waterline, not the lakebed; on land it is the usual ground contact.
  lighthouse.placementSurface='lake';

  registerProps({
    valeIsleBeacon:lighthouse,
    valeStarCourt:landmark('黄铜星环观象台',3.2,S=>{
      drum(S,2.55,2.44,-.15,.39,0,0,COL.stoneD,8); drum(S,2.18,1.78,.38,3.62,0,0,cream,8);
      for(let i=0;i<8;i++){const a=i*TAU/8,x=Math.sin(a),z=Math.cos(a);
        S.seg([2.05*x,.26,2.05*z],[1.77*x,3.65,1.77*z],.25,.15,COL.stone,{n:5,l:L_MASON});}
      drum(S,1.89,2.12,3.55,3.87,0,0,COL.stoneL,8);
      for(let i=0;i<8;i++){const a=(i+.5)*TAU/8,x=1.46*Math.sin(a),z=1.46*Math.cos(a);
        drum(S,.17,.14,3.84,5.32,x,z,cream,8); drum(S,.23,.24,5.20,5.4,x,z,COL.stoneL,8);}
      drum(S,2.05,1.77,5.36,5.68,0,0,verdigris,8,L_METAL); drum(S,.55,.35,5.65,6.39,0,0,COL.brass,8,L_METAL);
      const y=7.67; for(const [r,t,rot,c] of [[1.62,.098,[.15,.38,.23],COL.gold],[1.46,.088,[.28,1.87,.16],COL.brass],[1.69,.068,[1.03,.32,.06],verdigris]]) hoop(S,0,y,0,r,t,rot,c);
      S.seg([-.54,y-1.52,0],[.54,y+1.52,0],.059,.059,COL.brass,{l:L_METAL}); S.ico(.46,0,y,0,COL.gold,{d:1,l:L_METAL});
      S.ico(.19,.57,y+1.57,0,amber,{d:1,emis:.30});
    }),
    valeCraneLoft:landmark('云梁吊运栈楼',3.9,S=>{
      // Stone feet, open cross-braced trestle, enclosed granary and a projecting hoist.
      for(const x of [-1.50,1.50])for(const z of [-1.03,1.03]){
        stone(S,.83,.83,.83,x,.32,z); timber(S,[x,.69,z],[x,5.77,z],.21,.17);}
      for(const side of [-1,1]){
        timber(S,[-1.5,.82,side*1.03],[1.5,3.90,side*1.03],.13);timber(S,[1.5,.82,side*1.03],[-1.5,3.90,side*1.03],.13);
        timber(S,[side*1.5,.87,-1.03],[side*1.5,3.90,1.03],.13);}
      S.box(3.91,.23,3.08,0,3.97,0,COL.woodD,{l:L_WOOD}); stone(S,3.12,1.86,2.19,0,4.99,0,cream);
      for(const s of [-1,1]){for(const x of [-1.46,0,1.46])S.box(.14,1.9,.14,x,5.0,s*1.10,COL.woodD,{l:L_WOOD});
        S.box(3.21,.14,.15,0,5.59,s*1.10,COL.wood,{l:L_WOOD});}
      for(const s of [-1,1]){
        S.box(3.99,.17,1.87,0,6.30,s*.72,red,{l:L_SLATE,r:[s*.60,0,0]});
        const x=s*1.57; S.tri([x,5.90,-s*1.21],[x,6.81,0],[x,5.90,s*1.21],COL.wood,L_WOOD,.94);}
      S.box(4.06,.22,.18,0,6.83,0,COL.woodD,{l:L_WOOD});
      timber(S,[1.27,3.99,.67],[1.27,7.48,.67],.14);timber(S,[1.27,7.34,.67],[1.27,8.10,2.98],.14,.10);
      timber(S,[1.27,6.19,.67],[1.27,7.98,2.63],.085); S.cyl(.22,.19,1.27,8.05,2.91,COL.iron,{n:10,r:[0,0,HPI],l:L_METAL});
      S.seg([1.27,8.03,2.95],[1.27,4.91,2.95],.039,.039,COL.rope);S.ico(.46,1.27,4.55,2.95,COL.thatch,{d:1,sc:[.85,1.07,.83]});
    }),
    valeWindPine:landmark('崖顶卧云松',5.3,(S,rng)=>{
      const bark=mulC(COL.bark,1.32), leaf=mixC(COL.leaf,C(0x42756d),.57);
      roots(S,rng,7,1.95,1.65,bark);
      const spine=[[0,-.1,0],[-.65,2.72,.18],[-.28,4.73,-.11],[1.0,6.25,.04],[1.56,7.53,-.21],[2.06,8.18,-.34]];
      for(let i=1;i<spine.length;i++)timber(S,spine[i-1],spine[i],.70-i*.10,.60-i*.10,bark);
      // Stepped, windswept pads with visible gaps instead of scaling up the forest pine.
      for(const [idx,x,y,z,r] of [[2,-2.45,4.71,.60,1.54],[2,1.48,5.28,1.43,1.52],[3,-.82,6.22,-1.58,1.65],[3,2.69,6.65,.83,1.64],[4,.04,7.54,.64,1.33],[5,2.16,8.23,-.37,1.49]]){
        const a=spine[idx],k=[(a[0]+x)*.5,y-.42,(a[2]+z)*.5]; timber(S,a,k,.185,.126,bark);timber(S,k,[x,y,z],.13,.061,bark);
        for(let i=0;i<3;i++){const t=i*TAU/3+rng.range(-.15,.15);
          S.ico(r*.79,x+r*.43*Math.cos(t),y+.17+i*.06,z+r*.37*Math.sin(t),mulC(leaf,.85+i*.13),{d:1,sc:[1.08,.34,.86],sway:.32});}}
    }),
    valeAmberGinkgo:landmark('金扇古银杏',4.6,(S,rng)=>{
      const bark=mixC(COL.bark,COL.woodL,.48),gold=C(0xe5ac44),shade=C(0xb17429);
      roots(S,rng,8,2.18,2.04,bark);timber(S,[0,-.18,0],[-.16,4.24,.14],.82,.55,bark);timber(S,[-.16,4.2,.14],[.26,8.61,-.32],.53,.18,bark);
      for(let i=0;i<10;i++){
        const a=i*2.4+rng.range(-.16,.16), u=i/9, reach=2.52-1.27*u,x=Math.cos(a)*reach,z=Math.sin(a)*reach,y=5.25+4.05*u;
        const fork=[x*.56,y-.86,z*.56];timber(S,[0,2.70+4.71*u,0],fork,.32-.15*u,.16,bark);timber(S,fork,[x,y,z],.17,.08,bark);
        S.ico(1.26-.31*u,x,y+.29,z,mixC(shade,gold,rng.range(.24,.67)),{d:1,sc:[1.16,.83,1.09],sway:.25});
        S.ico(1.02-.24*u,x+.17,y+.85,z+.11,mulC(gold,rng.range(.89,1.14)),{d:1,sc:[1.20,.74,1.11],sway:.42});}
      S.ico(1.23,.10,9.74,-.24,gold,{d:1,sc:[1.14,1.08,1.03],sway:.44});
    }),
    valeAqueduct:landmark('断流高架引水渠',4.8,(S,rng)=>{
      const x=-1.28,y=3.48,r=1.52,R=1.93;
      for(const cx of [x-1.73,x+1.73]){
        stone(S,1.17,.49,1.56,cx,.14,0,COL.stoneD); stone(S,.83,3.06,1.23,cx,1.89,0);stone(S,1.05,.24,1.46,cx,3.43,0,COL.stoneL);}
      for(let i=0;i<11;i++){
        const a=i*PI/11,b=(i+1)*PI/11,c=i%3?COL.stoneL:cream;
        wedge(S,x,y,0,r,R,a,b,1.24,c);
        // The outer ring supports the trough; fill to its underside without closing the arch.
        const l=x+R*Math.cos(b),h=x+R*Math.cos(a),top=y+R,bt=y+R*Math.min(Math.sin(a),Math.sin(b));
        stone(S,h-l+.01,top-bt,(1.24-.14),(l+h)/2,(top+bt)/2,0,COL.stone);
        if(i>=7)wedge(S,x+3.46,y,0,r,R,a,b,1.24,c);
      }
      stone(S,4.06,.21,1.47,x,5.47,0,COL.stoneD);
      for(const s of [-1,1]){stone(S,3.96,.57,.24,x,5.82,s*.60);stone(S,4.03,.14,.31,x,6.12,s*.60,COL.stoneL);}
      for(let i=0;i<6;i++)S.rock(.25+i*.045,.8+i*.43,.10,rng.range(-.83,.55),COL.stoneD,{d:0});
    }),
    valeRoseRuin:landmark('月窗修院遗址',3.75,(S,rng)=>{
      const y=5.48;
      for(const [x,h] of [[-1.91,7.14],[1.91,5.55]]){
        stone(S,1.10,h,1.01,x,h*.5-.09,0);stone(S,1.36,.41,1.36,x,.18,0,COL.stoneD);
        for(let k=1;k<h/1.65;k++)stone(S,1.17,.15,1.13,x,k*1.65,0,COL.stoneL);
        stone(S,.78,.48,.86,x+.10,h+.10,-.03);}
      // Open oculus with stone tracery; missing roof and unequal side returns make it a ruin from behind too.
      for(let i=0;i<16;i++)wedge(S,0,y,0,1.39,1.72,i*TAU/16,(i+1)*TAU/16,.64,i%3?COL.stoneL:cream);
      for(let i=0;i<8;i++){const a=i*TAU/8;S.seg([.30*Math.cos(a),y+.30*Math.sin(a),0],[1.41*Math.cos(a),y+1.41*Math.sin(a),0],.071,.10,cream,{n:6,l:L_MASON});}
      for(let i=0;i<8;i++)wedge(S,0,y,0,.23,.36,i*TAU/8,(i+1)*TAU/8,.27,cream);
      for(let i=0;i<9;i++)wedge(S,0,2.0,0,1.25,1.60,i*PI/9,(i+1)*PI/9,.77,COL.stone);
      stone(S,3.48,.31,.82,0,3.79,0,COL.stoneL);
      for(const [z,h] of [[-.72,4.38],[-1.42,2.92],[-2.09,1.35]])stone(S,.73,h,.78,-1.91,h/2,z);
      S.cone(.67,1.38,-1.91,8.06,0,COL.slate,{n:4,l:L_SLATE,r:[0,PI/4,0]});
      for(let i=0;i<5;i++)S.rock(.26+i*.038,.25+i*.38,.12,rng.range(-1.75,-.6),COL.stone,{d:0});
    }),
  });
}
