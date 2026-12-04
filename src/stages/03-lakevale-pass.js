// 第三关 · 白礁湖。北为 -Z。开放的三条外路，收束为西南山嘴与湖湾间的一条镇街。
{
  const p = (kind, x, z, ry = 0, s = 1) => ({ kind, x, z, ry, s });
  const house = (x, z, ry, tall = false) => ({ kind: 'house', x, z, ry, tall });
  registerStage({
    id: 'lakevale_pass',
    name: { zh: '白礁湖 · 锁谷镇', en: 'Whitecap Lake: The Narrows' },
    story: {
      onStart(dir) { dir.focusCam(-64, 85, { dur: 4, zoom: .72 }); },
    },
    map: {
      // 量化后与二十倍压测图同为 324 × 324；不含外围迷雾，可玩轮廓面积同为 66300。
      biome: 'ashen', bh: 162, chunk: 9, batchInitialBuild: true,
      startGold: 560, foliageSeed: 6143, foliageMul: 12,
      roadPuddles: 0, ponds: [],
      playablePolygon: [[-133,-103],[-88,-135],[-29,-144],[40,-136],[94,-123],[128,-92],
        [138,-45],[135,12],[125,71],[105,114],[61,135],[3,145],[-51,142],[-102,129],
        [-112,106],[-108,88],[-95,77],[-80,70],[-77,63],[-90,51],[-116,41],[-133,21],[-139,-14]],
      outskirts: { width: 22, fogStart: 1.5, fogEnd: 19, ridge: { north: 5, east: 2, south: 8, west: 15 } },
      // 只雕刻看得见的岸线；东、南两侧的闭合边在迷雾裙边之外。西岸凹出镇港，东北留两个长岬。
      seas: [{ id: 'whitecap_lake', level: -.64, depth: 2.4, shoreWidth: 3.6, coastNoise: 1.2,
        polygon: [[202,-38],[202,204],[-36,204],[-34,153],[-36,137],[-48,123],[-53,113],
          [-46,99],[-44,86],[-48,78],[-55,70],[-52,61],[-40,55],[-21,58],[-7,57],
          [9,49],[27,39],[37,37],[48,43],[60,38],[66,26],[74,17],[88,18],[99,23],
          [108,16],[113,5],[123,0],[143,-2],[157,-11],[168,-29]] }],

      entrances: [{ id: 'quarry', kind: 'cave', x: -133, z: -35, crag: true },
        { id: 'pilgrims', kind: 'fog', x: -24, z: -158 }, { id: 'salt', kind: 'fog', x: 150, z: -56 }],
      gates: [{ id: 'citadel', x: -81, z: 101, keep: true }],
      roads: [
        { id: 'quarry_way', fromCave: 'quarry', toGate: 'citadel',
          pts: [[-136,-35],[-121,-35],[-110,-35],[-97,-30],[-85,-15],[-82,0],[-75,11],
            [-61,18],[-57,29],[-61,42],[-65,55],[-65,63],[-65,71],[-67,79],[-67,86],
            [-65,92],[-61,98],[-62,103],[-67,108],[-74,110],[-80,108],[-81,105],[-81,101]] },
        { id: 'priory_way', fromCave: 'pilgrims', toRoad: 'quarry_way',
          pts: [[-24,-158],[-26,-134],[-25,-112],[-17,-91],[0,-74],[6,-56],[2,-43],
            [-10,-31],[-20,-14],[-34,3],[-44,17],[-57,29]] },
        { id: 'salt_way', fromCave: 'salt', toRoad: 'quarry_way',
          pts: [[150,-56],[129,-55],[108,-45],[92,-29],[87,-10],[76,3],[60,9],[41,14],
            [26,10],[9,14],[-2,25],[-21,31],[-42,32],[-53,35],[-61,42]] },
      ],
      routes: [{ cave: 'quarry', gate: 'citadel', via: ['quarry_way'] },
        { cave: 'pilgrims', gate: 'citadel', via: ['priory_way','quarry_way'] },
        { cave: 'salt', gate: 'citadel', via: ['salt_way','quarry_way'] }],
      // 从山里出泉，经磨坊水轮横穿镇街（唯一的桥），最后几段已经在湖面之下。
      openStreamMouth: true,
      stream: [[-110,84],[-104,85],[-98,84],[-91,86],[-82,90],[-76,89],[-70,86],
        [-65,84.5],[-59,84],[-53,86],[-47,88],[-41,89]],
      // 不沿几百单位的道路等距撒塔位：重点是营堡、驿站、两次并道、关门和镇内最后一道弯。
      pads: [[-115,-31.5],[-99,-34.5],[-81,-15],[-78.5,-2],[-78,13],[-62,14],
        [-29,-116],[-14,-94],[-2,-71],[9,-57],[2,-52],[-11,-35],[-24,-15],[-36,0],[-46,14],
        [121,-56],[94,-26],[83,-10],[72,1],[64,12],[39,10],[25,14],[10,10],[-5,22],[-23,35],[-43,28],
        [-51,28.5],[-61,32],[-64,40],[-57,44],[-68,53],[-61.5,58],[-68.5,73],[-63.5,78],
        [-70,92],[-60,93.5],[-58,101.5],[-68,104],[-74,113.5],[-84.5,106]],
      props: [
        // 镇北：山嘴—角楼—双塔关—临水角楼。门下才有路，墙的两翼没有第二条入谷通道。
        p('valeGate',-65,67), p('valeWall',-70,67), p('valeWall',-74,67), p('valeWall',-78,67),
        p('valeCornerTower',-80,67), p('valeWall',-60,67), p('valeWall',-56,67), p('valeCornerTower',-54,67),
        p('valeWindPine',-85,65,-.5), p('valeWindPine',-92,71,.6,.85), p('signpost',-68,59,.7),

        // 上街靠山，下街临水。故意留出钟楼前庭、桥头与渡口的视线，不用住宅铺满岸边。
        house(-72,76,.22,true), house(-77,79,-.48), p('valeWatermill',-78,86.8,-1.45),
        p('valeHerbGarden',-85,81,.28), house(-88,92,.4), p('valeBellHall',-56,77,-.42),
        p('valeFerryman',-60,80,.3), house(-51,81,-.5), p('valeFishMarket',-51,92,-.55),
        p('cart',-55,91,.65), p('valeFerry',-45.2,94,1.42), p('valeCraneLoft',-50,99,-.4),
        p('valeIsleBeacon',-32,91,.40,1.12),
        house(-54,105,-.66,true), house(-55,110,.55), p('valeAmberGinkgo',-70,98,-.8),
        p('well',-64,101,.3), house(-65,114,.2), house(-71,118,-.13,true), p('valeHerbGarden',-78,116,.42),
        house(-89,104,-.24), house(-90,110,.31,true), p('valeWindPine',-98,98,-.32),
        p('valeStarCourt',-89,119,-.6), p('valeAmberGinkgo',-96,115,.2,.85),

        // 西线 · 采石军堡（最大）。营堡、成排的石屋和箭楼抱着一个院落，车队从院前上路。
        p('valeGarrison',-92,-14,-.55), p('watchtower',-100,-25,.3), house(-99,-17,.88,true),
        house(-103,-21,.9), house(-99,-11,.78), p('well',-103,-15), p('cart',-91,-20,.8),
        p('valeCornerTower',-92,-5), p('valeWall',-96,-5), p('valeWall',-100,-5), p('banner',-87,-10),
        p('valeAqueduct',-112,-47,.36), p('towerRuin',-120,-44,.3),

        // 北线 · 月窗驿（中等）。修院遗址仍占高处，旅人和药圃围绕旧井形成较安静的一组。
        p('valeRoseRuin',-4,-62,-.66,1.25), p('valeAmberGinkgo',-11,-65,.4),
        p('valeHerbGarden',-4,-55,.25), house(-9,-55,-.2,true), house(-13,-57,.45),
        p('well',-9,-60), p('valeTrailPost',12,-51,.25), p('signpost',9,-46,.25),
        p('valeAqueduct',-34,-104,-.62), p('valeWindPine',-39,-109,.4),

        // 东线 · 盐岬哨（最小）。离开驿道只剩岗棚、望楼和临水的吊货栈。
        p('valeTrailPost',66,3,-.43), p('watchtower',71,9), p('cart',62,3,.76),
        p('valeCraneLoft',77,13,-.35), p('valeFerry',81,17.5,-.12),
        p('valeWindPine',111,-37,.82), p('cairn',101,-43),

        // 路途上的轮廓标记：零散的崖松和废墟把长路分成几段，让远处的镇钟和灯塔仍然醒目。
        p('valeWindPine',-116,1,.4,1.13), p('valeWindPine',-122,5,-.8,.78),
        p('valeRoseRuin',30,-88,.8), p('towerRuin',37,-91), p('valeWindPine',43,-86,-.6),
        p('valeWindPine',-31,-41,.3), p('valeWindPine',-37,-37,-.8,.72),
        p('valeAqueduct',10,28,-.14), p('cairn',3,27,.4), p('valeWindPine',46,34,.6),
        p('valeTrailPost',-48,39,-.65,.85), p('signpost',-54,39,.45),
      ],
    },
  });
}
