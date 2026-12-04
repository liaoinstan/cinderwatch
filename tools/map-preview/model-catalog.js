// Menus enumerate live registries, not a copy of the game's roster or a filename whitelist.
const modelOrigins = new WeakMap();
function recordModelOrigins(registry, path) {
  for (const value of Object.values(registry)) if (!modelOrigins.has(value)) modelOrigins.set(value, path);
}
const modelLabels = {
  tree:'枯枝树', stump:'树桩', tuft:'草丛', pine:'松树', willow:'柳树', charred:'焦木', palm:'棕榈树', cactus:'仙人掌', reeds:'芦苇', lily:'睡莲', shroom:'蘑菇', log:'倒木',
  barrel:'木桶', crate:'木箱', banner:'旗帜', fence:'矮栅栏', palisade:'尖桩围栏', well:'水井', signpost:'路牌', statue:'雕像', obelisk:'方尖碑', house:'民居', watchtower:'瞭望塔',
  grave:'墓碑', cart:'推车', bones:'散骨', skull:'颅骨', ribcage:'肋骨', web:'蛛网', wallRun:'残墙', towerRuin:'残塔', gibbet:'绞架', cairn:'石堆', basalt:'玄武岩', spire:'岩柱', vent:'地热口', jar:'陶罐', icicles:'冰锥', drift:'积雪', crystal:'晶簇',
  sword:'锈剑', blade:'步兵剑', torch:'火把', shieldR:'圆盾', shieldH:'步兵盾', helm:'头盔', plate:'胸甲', bow:'弓', club:'木棒', greatsword:'巨剑', hood:'兜帽', robe:'长袍', staff:'法杖', drum:'战鼓', standard:'战旗', stick:'鼓槌', keg:'炸药桶', wraps:'绷带', wrapHead:'头部绷带', crown:'王冠', khopesh:'镰剑', iceclub:'冰槌', arrow:'箭矢', shell:'炮弹', coin:'金币', goo:'黏液', rubble:'碎石', plank:'木板',
};
function makeModelCatalog() {
  const all = [];
  function add(category, kind, id, source, data, name) {
    all.push({category, kind, id, source, data, name:name || data?.i18n?.zh?.name || modelLabels[id] || id});
  }
  for (const [id, d] of Object.entries(MON)) if (d.model) add(d.boss ? '首领' : '怪物', 'actor', id, modelOrigins.get(d), d);
  for (const [id, name] of [['foot','持盾步兵'],['torchbearer','火把步兵'],['bowman','驻塔弓手']]) {
    add('友方人物','actor',id,'src/kits/10-rig-base.js', { dmg:1, scale:id === 'bowman' ? .82 : 1, model(e) {
      e.bow = id === 'bowman'; e.torch = id === 'torchbearer'; e.weapon = e.bow ? null : KIT.item.blade; e.shield = id === 'foot' ? KIT.item.shieldH : null;
      return rigHuman(KIT.foot, SPEC.foot, e);
    } },name);
  }
  for (const [id, d] of Object.entries(TOWER)) add('防御塔','tower',id,modelOrigins.get(d),d);
  const propGroups = {'30-flora.js':'树木与植被','10-town.js':'城镇物件','20-ruins.js':'遗迹与自然物'};
  for (const [id, fn] of Object.entries(PROP)) {
    const source = modelOrigins.get(fn); add(propGroups[source.split('/').pop()] || '场景物件','prop',id,source,fn);
  }
  for (const [id, part] of Object.entries(KIT.item)) add('武器与装备','part',id,'src/kits/20-items.js',part);
  for (const [id, part] of Object.entries(KIT)) if (part instanceof PartBatch && id !== 'marker') add('弹药与掉落物','part',id,'src/kits/20-items.js',part);
  for (const [id,name] of [['keep','要塞与烽火塔'],['subGate','副城门'],['cave','山洞入口'],['fog','迷雾界碑'],['bridge','石桥'],['pad','塔位基座']]) add('地图建筑','structure',id,'src/content/props/10-town.js',null,name);
  return all;
}

// The game normally supplies these from the surrounding terrain/biome. Keep the example
// inputs here, not in the definitions; an ordinary (Soup, rng) prop needs no adapter.
function sampleProp(entry, rng) {
  const s = new Soup(), id = entry.id;
  const args = {barrel:[0,0,0,1,rng], crate:[0,0,0,1,rng], banner:[rng,COL.clothR], fence:[rng,3], palisade:[rng,3],
    skull:[0,0,0,.25,0], web:[[0,2,0],[-1,0,0],[1,.4,0]], wallRun:[rng,4,2], spire:[rng,3,[COL.stoneD,COL.stone,COL.stoneL]],
    icicles:[rng,2,10,.65], drift:[rng,1,COL.snow], crystal:[rng,COL.crystal,.18]};
  const tree = ['tree','pine','willow','charred','palm'].includes(id);
  entry.data(s, ...(args[id] || (tree ? [rng,3.5] : [rng]))); return s;
}
function sampleStructure(id, rng, mesh) {
  // A short, level road and one mount stand in for terrain; use the original builders.
  const n = 41, flat = Array(n).fill(0), rd = {n, px:flat.map((_,i)=>(i-20)*PATH_STEP), py:flat, pz:flat, tx:Array(n).fill(1), tz:flat, bridges:[{i:20,wlc:-1.5}]};
  const b = {rng, bio:{key:'forest'}, kx:0, keepY:0, keepOZ:0, rawGates:[{id:'main'},{id:'side',x:0,y:0,z:0}], rawCaves:[{id:'entry',x:0,z:0,kind:id}], routes:[rd], roadSegs:[rd], pads:[{x:0,y0:0,z:0}], fires:[], structs:[], heightAt:()=>0, playSdfAt:()=>0,
    put(s,x,z,o) { const m=mesh(s); m.position.set(x,o.y,z); m.rotation.y=o.ry || 0; }};
  if (id === 'pad') { for (const step of buildPads(b)) { /* exhaust builder */ } }
  else if (id === 'bridge') buildBridge(b);
  else if (id === 'keep' || id === 'subGate') buildKeep(b);
  else buildCave(b);
  for (const part of b.structs) {
    if (id === 'subGate' ? part.kind !== id : part.kind === 'subGate') continue;
    mesh(part.soup); for (const extra of part.extras || []) mesh(extra.soup,extra.mat);
  }
}
