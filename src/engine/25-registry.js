// ============================================================================
// engine/25-registry.js — 插件化实体注册中心与战场语义工具箱 (CTX)
// 让怪物、防御塔、建筑、生态与关卡完全解耦为独立可热插拔文件
// ============================================================================

const PROP = {};
const BIOMES = [];
const BIOME_DRESS = {};
const TOWER = {};
const TOWER_KINDS = [];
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
  def.icon = def.icon || def.id;
  TOWER[def.id] = def;
  if (!TOWER_KINDS.includes(def.id)) TOWER_KINDS.push(def.id);
  if (def.iconGrid && typeof PX !== 'undefined' && PX.registerIcon) PX.registerIcon(def.icon, def.iconGrid);
  if (def.initKit) registerKit(def.initKit);
  if (def.i18n && typeof I18N !== 'undefined' && I18N.extend) I18N.extend('towers', def.id, def.i18n);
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

function initKits() {
  for (const fn of _KIT_INITS) fn();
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
  slow(m, factor, dur) { slowMonster(m, factor, dur); },
  damageMonster(m, dmg, kind, dx, dz, tower) { return hitMonster(m, dmg, kind, dx, dz, tower); },
  aoeMonsters(x, z, radius, fn) { forNearMons(x, z, radius, fn); },
  stunTowers(x, z, radius, stunSec) {
    const r2 = radius * radius;
    for (const tw of G.towers) {
      if (tw.alive && tw.state === 'active' && dist2(tw.x, tw.z, x, z) < r2) {
        tw.stun = Math.max(tw.stun || 0, stunSec);
        fxTimed(5, tw.x, tw.y + 2, tw.z, 3, 3, .6, 1.2, 2.4, .9, .3);
      }
    }
  },
  shake(amt) { FX.shake = Math.min(1.2, FX.shake + amt); },
  sfx(name, x, z, gain, pitch) { sfx(name, x, z, gain, pitch); },
  get director() { return typeof DIRECTOR !== 'undefined' ? DIRECTOR : null; },
};
