// Project JS, not JSON or a sandbox. Capture the registration in this call only.
function readStageScript(text) {
  let count = 0, map;
  function capture(def) { count++; map = def; }
  // Archived inline stages are still independently previewable. New stages only reference a map.
  function legacyStage(def) {
    if (!def?.map) throw new Error('这是关卡规则文件，请打开 src/content/maps/ 中对应的地图。');
    capture({ id: def.id, name: def.name, ...def.map });
  }
  new Function('registerStage', 'registerMap', '"use strict";\n' + text)(legacyStage, capture);
  if (count !== 1 || !map || typeof map !== 'object') {
    throw new Error('文件必须通过 registerStage 或 registerMap 注册一张手工地图。');
  }
  return map;
}
