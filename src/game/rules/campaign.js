// Maps contain geometry; a stage selects a map and supplies the rules/story for one battle.
const CAMPAIGN_STAGES = [], DEFAULT_STAGE_BY_MAP = new Map();
function registerStage(def, { campaign = true } = {}) {
  // Compatibility for previously authored inline stages (including the public debug API).
  if (def.map) {
    const { startGold, battle, ...geometry } = def.map;
    const map = registerMap({ id: def.id, name: def.name, ...geometry });
    const support = battle?.gateSupport;
    // Old files predate a configurable roster. Use the registered ordinary combat soldiers.
    const rules = support && !support.roster ? { ...battle, gateSupport: { ...support,
      roster: Object.values(SOLDIER).filter(s => !s.hero && (s.attack === 'melee' || s.attack === 'bow')).map(s => s.id),
    } } : battle;
    def = { mapId: map.id, startGold, battle: rules, story: def.story, progression:def.progression };
  }
  if (!CUSTOM_MAP_BY_ID[def.mapId]) throw new Error('Stage refers to unknown map: ' + def.mapId);
  if (campaign) CAMPAIGN_STAGES.push(def);
  // #map selects the first scenario on a map. Campaign slots may reuse that map.
  if (!DEFAULT_STAGE_BY_MAP.has(def.mapId)) DEFAULT_STAGE_BY_MAP.set(def.mapId, def);
}
function battlefieldForLevel(level) {
  if (HASH.map !== undefined) {
    const map = HASH.map === 'random' ? null : CUSTOM_MAP_BY_ID[HASH.map] || CUSTOM_MAPS[+HASH.map] || null;
    return { map, stage: map && DEFAULT_STAGE_BY_MAP.get(map.id) || null };
  }
  const stage = HASH.seed === undefined && HASH.biome === undefined ? CAMPAIGN_STAGES[level] : null;
  return { map: stage ? CUSTOM_MAP_BY_ID[stage.mapId] : null, stage: stage || null };
}
function bindBattleStage(stage) {
  G.stage = stage;
  DIRECTOR.bindStage(stage);
}
