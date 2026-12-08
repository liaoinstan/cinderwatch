// A cropped, re-staged copy of the forest approach at Mirrorlake. This is a shot,
// not a registered map or stage: no campaign IDs, exits, waves or test settings.
const WEST_BRIDGE_SHOWCASE = {
  map: {
    biome: 'forest', foliageSeed: 2026, bh: 16, chunk: 8,
    playablePolygon: [[-17,-14],[-4,-16],[14,-13],[17,3],[14,15],[-12,16],[-17,6]],
    outskirts: { width: 8, density: 0, ridge: { west: 2.5, north: 1.5 } },
    // Route endpoints are sampling anchors only. Neither structure is built.
    entrances: [{ id: 'west', kind: 'fog', x: -17, z: -4 }], gates: [{ id: 'east', x: 17, z: 3 }],
    road: [[-18,-4],[-12,-3.4],[-6,-1],[0,0],[7,.6],[13,2],[17,3]],
    stream: [[-4,-17],[-2,-8],[0,0],[.6,5],[4,11],[7,17]],
    roadPuddles: 0, ponds: [], autoFoliage: false,
    props: [
      { kind: 'palisade', x: 6, z: -2, ry: .2, len: 3 },
      { kind: 'watchtower', x: -7.4, z: -6.8, ry: .7 },
      { kind: 'cart', x: -8.4, z: -.2, ry: -.6, broken: true },
      { kind: 'banner', x: 3.3, z: 3.4, ry: .65, blue: true }, // Across the road from the tower, with clear ground for its shadow.
    ],
  },
  // Hand-place the silhouettes: keep the foreground bank and bridge deck clear.
  trees: [[-14,-8,4],[-11,-7,5],[-12,0,3.2],[-9,-9,4.6],[-5,-7,3.6],[-3,-12,5],
    [3,-9,4.3],[5,-6,3.8],[9,-7,5.1],[13,-3,4.5],[-10,5,3.2]],
  *decorate(b) {
    BOARD_BUILDERS.bridge(b);
    yield* BOARD_BUILDERS.scenery(b);
    const tree = new Soup();
    for (const [x,z,h] of this.trees) {
      PROP.pine(tree.clear(), b.rng, h); b.put(tree, x, z, { ry:b.rng()*TAU }); yield;
    }
    // Light the two upstream bridgeposts with sconces rather than a castle beacon.
    const route = b.routes[0], post = new Soup(), p = {};
    post.cyl(.18,.23,0,.10,0,COL.iron,{ n:6, rt:1.4 });
    for (const d of [-3.25,3.25]) {
      pathAt(route,b.cross.s+d,p);
      const x = p.x+p.tz*1.57, z = p.z-p.tx*1.57, y = p.y+1.20;
      b.put(post,x,z,{y});
      b.fires.push({ effect:'sconce-fire', x,y:y+.2,z,size:.29 });
      b.env.unshift({ x,y:y+.45,z,c:0xffb266,I:22,d:7,flick:1 });
    }
    const { x, z, yaw, level } = this.tower;
    const y = b.heightAt(x, z), model = new Soup();
    const { pieces, mounts } = buildTowerBlueprint(TOWER.archer, level);
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    function world([px, py, pz]) {
      return { x: x + px * cos + pz * sin, y: y + py, z: z - px * sin + pz * cos };
    }
    for (const piece of pieces) model.merge(piece.soup, { p: [0, piece.y, 0] });
    b.put(model, x, z, { y, ry: yaw, ao: null });
    const flame = world(mounts.flame);
    b.fires.push({ effect:'sconce-fire', ...flame, size: mounts.flameSize });
    b.env.unshift({ ...flame, c: 0xffad55, I: 40, d: 10, flick: 1 });
    b.showcaseArcher = { ...world(mounts.archers[0]), yaw };
  },
  camera: { yaw: .78, elev: .43, zoom: 2.7, roadOffset: 5.1, shift: 3.3, height: 1.42 },
  tower: { x: 3.3, z: -2.6, yaw: -1.25, level: 0, range: 7.8, rate: 1.9, damage: 7 },
  monsters: { roster: [{ unit: 'skel', torch: true }, { unit: 'wolf' }, { unit: 'skel' }, { unit: 'spider' }],
    leadOffset: 3.7, limit: 7, interval: 2.45 },
  // Rally behind the eastern bridgeposts. Pursuit and bow range are unchanged.
  guardPosts: [
    { unit: 'footman', moveSpeed:1.6, offset: 5.35, lane: .66, torch: true },
    { unit: 'footman', moveSpeed:1.6, offset: 5.55, lane: -.66 },
    { unit: 'bowman', moveSpeed:1.6, offset: 6.1, lane: -.75 },
  ],
};
