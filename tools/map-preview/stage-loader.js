// Project JS, not JSON or a sandbox. Capture the registration in this call only.
function readStageScript(text) {
  let count = 0, map;
  function capture(def) { count++; map = stageMapDefinition(def); }
  new Function('registerStage', 'registerMap', '"use strict";\n' + text)(capture, capture);
  if (count !== 1 || !map || typeof map !== 'object') {
    throw new Error('文件必须通过 registerStage 或 registerMap 注册一张手工地图。');
  }
  return map;
}
