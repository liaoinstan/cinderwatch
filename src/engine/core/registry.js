// ============================================================================
// engine/core/registry.js — 插件化实体注册中心与战场语义工具箱 (CTX)
// 按 ID 注册内容；召唤、波次与测试夹具可能引用这些 ID。
//
// 【注册契约速查】
// 1. registerMonster(def)  -> 见 src/content/monsters/*.js
//    - id, i18n: { zh: { name, tip }, en: ... }
//    - stats + growth (combat/stats.js), baseKillXp, rad, mass, bounty, lives, hitH, top, atkT, scale, death
//    - eye: [r, g, b]（发光眼颜色） | eyePos: [x, y, z, size]（头部局部偏移，如 SKEL_EYE）
//    - roster: [cost, min, max, gap, unlockWave, weight]（省略则不进常规波次刷怪池）
//    - initKit()：用于延迟创建专属 PartBatch；注册时渲染资源还没就绪
//    - model(m)：每帧拼装该单位的骨骼矩阵并返回头部/主躯干矩阵供眼睛发光点挂载
//    - traits: [TRAIT.xxx(...)] + 可选生命周期钩子 onSpawn/onTick/onHurt/onAttack/onDraw/onDeath
//
// 2. registerTower(def)    -> 见 src/content/towers/*.js
//    - id, cost[3], range[3], levelStats[3], weapon intervals, light[3], air, ground, iconGrid, i18n
//    - blueprint(lvl, piece, mounts)：用 Soup 构建 1~3 级静态建筑分块并记录挂点 mounts
//    - onFinish(tower, mounts, lvl) / onUpdate(tower, dt, def, lvl, ctx)
//    - onDraw(tower): submit dynamic visuals during a frozen transition; do not advance combat.
// 3. registerSoldier(def) -> src/content/soldiers/；stats/attack 可供援军读取；model(e) 只负责外观。
//    同一兵种可声明 variants: [{id, name, pose}]，pose 是区分外观的角色状态。
// ============================================================================

// Effect definitions (building blocks and finished products), never live GPU resources.
const EFFECTS = Object.create(null);
function registerEffect(def) {
  if (!def.id || typeof def.play !== 'function' || EFFECTS[def.id]) throw Error('Invalid or duplicate effect: ' + def.id);
  EFFECTS[def.id] = def;
}
function registerProductEffect(def) {
  def.product = true;
  registerEffect(def);
}
// Resolve a component once at definition time, not once per visible tower per frame.
function effectPartPlayer(id, kind, catalog = EFFECTS) {
  const part = catalog[id];
  if (!part || part.product || part.kind !== kind) throw Error(`缺少 ${kind} 类型的特效零件：${id}`);
  return part.play.bind(part);
}
const PROP = {};
const BIOMES = [];
const BIOME_DRESS = {};
const TOWER = {};
const TOWER_KINDS = [];
const SOLDIER = {};
const MON = {};
const ROSTER = {};
const RIGS = {};
const EYES = {};
const KIT = { item: {} };
const _KIT_INITS = [];

function registerKit(fn) {
  if (typeof fn === 'function') _KIT_INITS.push(fn);
}

function registerProp(name, fn) {
  PROP[name] = fn;
}

function registerProps(obj) {
  Object.assign(PROP, obj);
}

function registerBiome(def) {
  if (!def || !def.key) return;
  BIOMES.push(def);
  if (typeof def.dress === 'function') BIOME_DRESS[def.key] = def.dress;
  if (def.i18n && typeof I18N !== 'undefined' && I18N.extend) I18N.extend('biomes', def.key, def.i18n);
}

function registerTower(def) {
  if (!def || !def.id) return;
  def.levelStats = def.levelStats.map(s => combatStats(s));
  def.icon = def.icon || def.id;
  TOWER[def.id] = def;
  if (!TOWER_KINDS.includes(def.id)) TOWER_KINDS.push(def.id);
  if (def.iconGrid && typeof PX !== 'undefined' && PX.registerIcon) PX.registerIcon(def.icon, def.iconGrid);
  if (def.initKit) registerKit(def.initKit);
  if (def.i18n && typeof I18N !== 'undefined' && I18N.extend) I18N.extend('towers', def.id, def.i18n);
}

function registerUnitStats(def) {
  def.stats=combatStats(def.stats);
  for (const k in def.growth) {
    const rate=def.growth[k];
    if (!['maxHp','attackPower','regenFlat'].includes(k) || !Number.isFinite(rate) || rate<0)
      throw Error('Invalid growth '+def.id+': '+k);
  }
}
function registerSoldier(def) {
  if (!def || !def.id || typeof def.model !== 'function') return;
  registerUnitStats(def);
  const a=def.basicAttack;
  if (a?.kind==='spell' && (!Number.isFinite(a.castTime) || !Number.isFinite(a.cooldown) || a.castTime<0 || a.cooldown<0 || a.castTime+a.cooldown<=0 || typeof a.fire!=='function')) throw Error('Invalid spell attack: '+def.id);
  SOLDIER[def.id] = def;
  if(def.captainPassive && def.passive) def.captainTraits=HERO_TRAIT.compose(def.passive,def.captainPassive);
  if (def.portraitGrid && typeof PX !== 'undefined') PX.registerIcon(def.id, def.portraitGrid);
  if (!def.hero && def.initKit) registerKit(def.initKit);
}

function _compileHooks(def) {
  const hooks = { onSpawn: [], onTick: [], onHurt: [], onAttack: [], onDraw: [], onDeath: [] };
  for (const tr of (def.traits || [])) {
    if (!tr) continue;
    for (const k in hooks) if (typeof tr[k] === 'function') hooks[k].push(tr[k]);
  }
  for (const k in hooks) if (typeof def[k] === 'function') hooks[k].push(def[k]);
  return hooks;
}

function registerMonster(def) {
  if (!def || !def.id) return;
  registerUnitStats(def);
  if (def.baseKillXp!==undefined && (!Number.isSafeInteger(def.baseKillXp) || def.baseKillXp<0)) throw Error('Invalid kill XP: '+def.id);
  def._hooks = _compileHooks(def);
  MON[def.id] = def;
  if (def.roster) {
    const r = def.roster;
    ROSTER[def.id] = Array.isArray(r) ? r : [r.cost, r.min, r.max, r.gap, r.unlock, r.weight];
  }
  if (def.model) RIGS[def.id] = def.model;
  EYES[def.id] = def.eyePos === undefined ? null : def.eyePos;
  if (def.initKit) registerKit(def.initKit);
  if (def.i18n && typeof I18N !== 'undefined' && I18N.extend) I18N.extend('monsters', def.id, def.i18n);
}

// A battle builds only its selected hero's batches. A catalog can opt in to all of them.
const _heroKitScene = new WeakMap();
function ensureHeroKit(def) {
  if (def.initKit && _heroKitScene.get(def) !== R.scene) { def.initKit(); _heroKitScene.set(def, R.scene); }
}
function initKits(includeHeroes = false) {
  for (const fn of _KIT_INITS) fn();
  if (includeHeroes) for (const def of Object.values(SOLDIER)) if (def.hero) ensureHeroKit(def);
}

// 递给所有怪物/防御塔钩子的高级语义化战场工具箱（无需触碰底层渲染与哈希网格）
const CTX = {
  get time() { return G.t; },
  get board() { return G.B; },
  get monsters() { return G.mons; },
  get footmen() { return G.men; },
  get towers() { return G.towers; },
  every(ent, key, interval, initRatio = 1.0) {
    const k = '_tm_' + key;
    if (ent[k] === undefined) ent[k] = interval * initRatio;
    ent[k] -= R.stepDt || 0.033;
    if (ent[k] <= 0) { ent[k] = interval; return true; }
    return false;
  },
  spawn(type, opts) { return spawnMonster(type, opts); },
  slow(m, factor, dur) { applyUnitSlow(m, factor, dur); },
  damageMonster(m, dmg, kind, dx, dz, tower, school) { return hitMonster(m, dmg, kind, dx, dz, tower, school); },
  aoeMonsters(x, z, radius, fn) { forNearMons(x, z, radius, fn); },
  stunTowers(x, z, radius, stunSec) {
    const r2 = radius * radius;
    for (const tw of G.towers) {
      if (tw.alive && tw.state === 'active' && dist2(tw.x, tw.z, x, z) < r2) {
        tw.stun = Math.max(tw.stun || 0, stunSec);
        EFFECTS['stun-static'].start(tw);
      }
    }
  },
  shake(amt) { FX.shake = Math.min(1.2, FX.shake + amt); },
  sfx(name, x, z, gain, pitch) { sfx(name, x, z, gain, pitch); },
  get director() { return typeof DIRECTOR !== 'undefined' ? DIRECTOR : null; },
};
