// 镇区局部坐标：南口对准湖畔东门，东留潮岸，西街绕到北堡背后的缓坡。
{
  const p = (kind,x,z,ry=0,s=1) => ({kind,x,z,ry,s});
  const home = (x,z,ry,tall=false) => ({kind:'house',x,z,ry,tall});
  const boundary = [[7.7,12],[11.5,12],[14,6],[15,-3],[13,-9],[7,-11],[-8,-11.5],
    [-19,-9],[-25,-5],[-25,1],[-21,5],[-15,5.6],[-6,4.8],[1,5.4],[6,7]];
  registerMap({
    id:'stonebound_town', name:{zh:'界碑镇 · 湖岭钟市',en:'Stonebound: Lakeside Bell Market'},
    biome:'forest', bh:27, chunk:9, foliageSeed:2026, autoFoliage:false, ponds:[], roadPuddles:0,
    playablePolygon:boundary, outskirts:{width:12,ridge:{north:.35,west:1.8,east:.4,south:.3},density:0},
    // 独立布景中的门外驿道；拼接时沿用宿主的城门、河流和战斗路网。
    stream:[[-27,19],[-12,18],[1,17],[10,17],[18,16],[23,15]],
    seas:[{level:-.58,shoreWidth:4.4,polygon:[[18,-40],[40,-40],[40,40],[17,40],[18,0]]}],
    entrances:[{id:'approach',kind:'fog',x:9.5,z:24}], gates:[{id:'postern',x:9.5,z:10,keep:true}],
    roads:[{id:'approach',fromCave:'approach',toGate:'postern',pts:[[9.5,24],[9.5,18],[9.5,10]]}],
    routes:[{cave:'approach',gate:'postern',via:['approach']}], gateBuilding:false, pads:[],
    // 步行街贴着现有地面，不像攻城路那样削坡、引水或生成桥梁。
    lanes:[
      {width:2.2,pts:[[9.5,10],[9.5,6.5],[8.8,3],[6.5,.5],[2,-1],[-4,-2],[-10,-1.6],[-16,0],[-19.65,.4]]},
      {width:1.5,pts:[[8.8,3],[11,.6],[11.3,-3],[9.2,-5.6],[4,-6.4],[0,-6.5],[-4,-6],[-7,-4],[-10,-1.6]]},
      {width:1.35,pts:[[-4,-2],[-3.2,.6],[-.7,2.4],[3.5,2.8],[6.5,.5]]},
      {width:1.45,pts:[[-16,0],[-18.2,-2.2],[-18.3,-4.9],[-17.6,-7.5]]},
    ],
    props:[
      {...p('valeGate',9.5,10),outerGate:true},
      // 东门内先见招募哨棚；市集只占湖岸内侧的干地，不把建筑摆进水里。
      p('valeTrailPost',5.4,5.2,.36,.76),p('signpost',10.9,5.6,.4),home(13.1,3,.9),
      p('valeFishMarket',14.1,-1.7,-.95,.68),p('cart',13.4,-5.5,-.5,.72),home(10.9,-7.8,-.22,true),
      p('valeBellHall',6.2,-2.8,.22,.79),p('well',-.1,-4.3,.2,.76),home(7.1,-8.6,.08),
      // 中段窄脊留给井巷；房子错开朝向，让出街口和北堡背墙。
      home(-.6,5.1,-2.88),p('valeHerbGarden',-3.7,3,.24,.65),
      home(-2.5,-8.7,.25,true),home(-7,-8.1,-.32),home(-10.2,-7.8,-.12,true),
      // 西侧背风台地为军需院，南面朝校场；外圈由民居和药圃收住。
      p('valeGarrison',-13.5,-4.8,.08,.68),p('banner',-15,1.2,0,.85),
      p('valeTrailPost',-21.8,-3.1,.8,.78),p('well',-22.6,.3,.2,.7),
      home(-18.2,3,-2.82,true),home(-12.7,2.5,2.95),home(-8.3,2.4,-3.05,true),
      p('valeHerbGarden',-21.6,-5.9,.4,.72),p('valeAmberGinkgo',-23,2.2,.3,.64),
    ],
  });
}
