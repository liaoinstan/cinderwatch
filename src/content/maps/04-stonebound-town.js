// 同一份钟市、军需院和井巷供独立预览与首关东门内城使用。
{
  const p = (kind,x,z,ry=0,s=1) => ({kind,x,z,ry,s});
  const home = (x,z,ry=0,tall=false) => ({kind:'house',x,z,ry,tall});
  const fence = (x,z,ry,len) => ({kind:'fence',x,z,ry,len});
  const flag = (x,z,ry,blue=false) => ({kind:'banner',x,z,ry,blue});
  const turn = Math.PI/2;
  registerMap({
    id:'stonebound_town', name:{zh:'界碑镇 · 双桥钟市',en:'Stonebound: The Two Bridges'},
    biome:'forest', bh:28, chunk:7, foliageSeed:7214, autoFoliage:false, ponds:[], roadPuddles:0,
    // 可玩轮廓面积 2005，约为镜月湖畔 3315 的 60.5%；外围山雾不计入面积。
    playablePolygon:[[-25,-9],[-22,-19],[-14,-23],[5,-23],[16,-20],[23,-13],[24,4],
      [22,15],[15,21],[-2,23],[-16,22],[-23,16],[-26,6]],
    outskirts:{width:12,fogStart:0,fogEnd:11,ridge:{north:5,east:3,south:1,west:2}},
    stream:[[1,-31],[2,-23],[3.3,-17],[3,-12],[.9,-6],[.6,1],[1.2,6],[-.2,12],[-.1,16],[2.5,23],[5,30]],
    entrances:[{id:'west_road',kind:'fog',x:-28,z:1}],
    gateBuilding:false,
    gates:[{id:'fort',x:-9,z:-13,keep:true}],
    roads:[
      // 只把西驿道至北堡列为防守路线，桥市和住区的道路不承载怪潮。
      {id:'muster',fromCave:'west_road',toGate:'fort',pts:[[-28,1],[-22,1],[-15,1],[-11,1],[-9,-1],[-9,-6],[-9,-13]]},
      {id:'high_street',fromRoad:'muster',pts:[[-12,1],[-8,1],[-3,1],[3,1],[9,1],[14,.8],[18,1.8],[23,4]]},
      {id:'mill_lane',fromRoad:'muster',pts:[[-15,1],[-15,5],[-14,9],[-12,12],[-7,12],[-2,12],[4,12],[10,12.5],[16,12],[20,10]]},
      {id:'weavers_lane',fromRoad:'high_street',toRoad:'mill_lane',pts:[[15,1],[14.5,4.5],[14,8],[15,12]]},
      {id:'wharf_lane',fromRoad:'high_street',pts:[[8.5,1],[8.3,-3],[8,-7],[8.7,-11],[10,-15],[13,-17]]},
      {id:'drill_lane',fromRoad:'muster',pts:[[-9,-5],[-13,-5],[-17,-5.5],[-20,-7.5]]},
    ],
    routes:[{cave:'west_road',gate:'fort',via:['muster']}], pads:[],
    props:[
      // 西门、北堡与军需院：沿墙的硬直线，旗下的校场留空，营房与军需棚面向它。
      ...[p('valeGate',-21.8,1,turn), p('valeWall',-21.8,-4,turn), p('valeWall',-21.8,-8,turn),
        p('valeCornerTower',-21.8,-10.7), p('valeWall',-21.8,6,turn), p('valeCornerTower',-21.8,8.7)].map(p=>({...p,outerGate:true})),
      home(-9,-16.1,.08,true), p('valeFishMarket',-4.8,-14.4,-.35,.85), p('well',-12.2,-13.2,0,.72),
      p('valeGarrison',-16.5,-9.6,0,.92), p('valeTrailPost',-4.1,-8.4,-.14,.86),
      p('cart',-14.4,-2.1,1.38), flag(-11.4,-9.4,.15,true), flag(-6.6,-9.4,-.12),
      p('statue',-5.4,-4.7,.3), p('watchtower',-18.2,-16.3,-.25), p('signpost',-18,-1.1,.9),

      // 钟市：桥头进镇先见界碑，钟楼门前为聚集空地；北边的货从河栈、手车送到布篷下。
      p('valeBellHall',14,-4.6,-.10,1.15), p('obelisk',11.4,-1.5,.20,.78),
      p('valeCraneLoft',6.3,-16.4,-turn,.84), p('valeFerry',4.4,-11.3,-turn,.76),
      p('valeFishMarket',11.2,-8.4,-turn,.92), p('valeFishMarket',12.4,-12.1,-2.78,.93),
      p('cart',6,-6.8,-.25), p('cart',16,-10.5,1.24), p('valeFerryman',4.4,-2.25,.25,.78),
      home(17.2,-14.5,-.35,true), home(19.2,-10.6,-1.3), home(19.8,-6.6,-1.4,true),
      home(19.5,-2.3,-1.25), p('signpost',6.1,2.7,.2), p('well',17.6,-5.2,.35,.8),
      p('valeWatermill',-2.6,-5.2,-.18,.98), home(-2.2,-10.6,-1.78),

      // 井巷民居：东岸短排屋围合两处院子；窗和门朝巷道，不沿边界摆同一排模型。
      home(6.1,4.3,.14,true), home(9.7,4.2,-.12), home(11.25,8,-2.88,true), home(6,8.6,2.96),
      home(18.5,5.9,-1.30,true), home(20.9,8.0,-1.54), p('well',8.4,6.6,.6,.82),
      home(4.3,15.7,.35), home(8.1,15.5,.11,true), home(11.8,15.8,-.12), home(16,15.4,-.45,true),
      p('valeHerbGarden',8.8,19,.14,.82), fence(4.8,18.3,.2,2.9), p('valeAmberGinkgo',14,18.5,-.5,.63),

      // 南桥通往磨坊家属的后巷：一道篱笆、一车柴、一眼共用井。近桥两端留出转身的位置。
      home(-17.7,4.6,turn), home(-18.2,8.2,1.38,true), home(-18.4,12,1.18),
      home(-11.4,4.25,.18), home(-7.6,4.6,-.25,true), p('cart',-10.4,7.65,.35),
      p('valeHerbGarden',-5.2,8.1,-.15,.85), fence(-8.1,8.8,-.2,2.8),
      home(-16.5,16.3,.54,true), home(-12.7,17.4,.08), home(-8.5,16.1,-.20,true), home(-4.8,15.4,-.50),
      p('well',-13.8,14.4,.5,.75), p('valeHerbGarden',-9.5,19.5,.12,.79),
      p('valeAmberGinkgo',-19.8,14.8,.4,.61), p('signpost',-3.8,13.8,.60),
    ],
    // 只在岸边与镇缘种植，保留城门、钟市与两座桥之间的视线，不在院里随机撒树。
    landscapeBands:[
      {kind:'pine',habitat:'land',seed:22,points:[[-19,-17],[-14,-20],[-5,-21],[.5,-20]],width:1.6,count:9,height:3.3,radius:1,scale:[.75,1.12]},
      {kind:'pine',habitat:'land',seed:44,points:[[15,-17.8],[19.4,-14],[21.5,-8.3],[22.4,-2]],width:1.1,count:6,height:2.9,radius:.9,scale:[.78,1.1]},
      {kind:'reeds',habitat:'bank',seed:50,points:[[2.7,-19],[3,-10],[.8,-4],[.6,2],[1,6],[-.3,11],[-.1,16],[1.8,21]],width:2.1,count:23,radius:.33,scale:[.7,1.24]},
      {kind:'shoreRock',habitat:'bank',seed:51,points:[[1,5],[-.4,12],[-.3,16],[2.4,22]],width:1.9,count:6,radius:.6,scale:[.65,.94]},
    ],
  });
}
