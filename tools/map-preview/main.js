const canvas = document.querySelector('#gl'), statusLine = document.querySelector('#status');
const fitButton = document.querySelector('#fit'), motion = document.querySelector('#motion'), reload = document.querySelector('#reload');
const homeYaw = CAM.yaw, homeElev = CAM.elev;
let board = null, initialized = false, fitZoom = 1, overview = true, lost = false;
let playing = true, frameId = 0, lastFrame = null, revision = 0, pending = Promise.resolve(), current = null;
function status(state, text) { statusLine.dataset.state = state; statusLine.textContent = text; }

let modelMode = false, studio = null;
function ensureRenderer() {
  if (!initialized) { initBoardRenderer(); initPadMarker(); initialized = true; }
}
function setMode(model) {
  if (model === modelMode) return;
  stopFrames(); modelMode = model; drag = null;
  document.body.dataset.view = model ? 'model' : 'map';
  for (const [name,active] of [['map',!model],['model',model]]) {
    document.querySelector('#'+name+'-panel').hidden = !active;
    document.querySelector('#show-'+name).setAttribute('aria-pressed',String(active));
  }
  if (model && !studio) try {
    if (lost) throw new Error('WebGL 已断开，请刷新页面。');
    ensureRenderer(); studio = createModelStudio(invalidate);
  } catch (e) {
    const out = document.querySelector('#model-info'); out.dataset.state='error'; out.textContent=e.message;
  }
  canvas.style.visibility = (model ? studio : board) ? '' : 'hidden'; invalidate();
}
document.querySelector('#show-model').onclick = () => setMode(true);
document.querySelector('#show-map').onclick = () => setMode(false);
function drawMap(dt) {
  projectBoardCamera(board, Math.max(280, CAM.dist + 2 * board.wbh + 40));
  updateViewBounds();
  // Environment clock only: no game step, waves, AI or director.
  const t = SH.uTime.value += dt;
  beginParts(); updateFX(dt, t); drawPadMarkers(board, t, 1); endParts(); endFX(dt);
  updateLights(dt, t, CAM.x, CAM.z); collectMistLights();
  R.fade = 1; renderFrame();
}
function invalidate() {
  if (!frameId && (modelMode ? studio : board) && !document.hidden && !lost) frameId = requestAnimationFrame(now => {
    frameId = 0;
    const dt = (modelMode || playing) && lastFrame !== null ? clamp((now - lastFrame) / 1000, 0, .05) : 0;
    lastFrame = now; if (modelMode) studio.draw(dt); else drawMap(dt);
    if (modelMode ? studio.animate : playing) invalidate(); else lastFrame = null;
  });
}
function stopFrames() {
  cancelAnimationFrame(frameId); frameId = 0; lastFrame = null;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopFrames(); else invalidate(); });
motion.onclick = () => {
  playing = !playing; stopFrames(); motion.setAttribute('aria-pressed', String(!playing));
  motion.textContent = playing ? '暂停动画' : '继续动画'; invalidate();
};
function measureOverview() {
  projectBoardCamera(board);
  const span = 2 * Math.SQRT2 * board.wbh;
  fitZoom = CAM.base / (1.08 * Math.max(span / CAM.aspect, span * Math.sin(homeElev) + 6));
}
function home() {
  CAM.yaw = homeYaw; CAM.elev = homeElev; CAM.x = CAM.z = 0; CAM.zoom = fitZoom; overview = true; invalidate();
}
function releaseMap() {
  stopFrames();
  if (board) {
    for (const flame of board.flames || []) removeFlame(flame);
    clearFX(); disposeBoard(board); FX.groundAt = null; LT.beaconPos = null; LT.envSrc = [];
    board = null;
  }
  if (!modelMode) canvas.style.visibility = 'hidden'; else invalidate();
  fitButton.disabled = motion.disabled = true;
}
const mapSelect = document.querySelector('#maps');
const mapName = map => (typeof map.name === 'string' ? map.name : map.name?.zh || map.name?.en) || map.id;
for (const map of CUSTOM_MAPS) mapSelect.add(new Option(mapName(map), map.id));
mapSelect.onchange = () => {
  const map = CUSTOM_MAP_BY_ID[mapSelect.value];
  if (map) openSource({map, name:mapName(map)});
};
function openSource(source, keepView = false) {
  mapSelect.value = source.map?.id || '';
  setMode(false);
  const id = ++revision;
  let name = source.name || '拖入文件';
  status('loading', `${name} · 正在读取…`);
  // boardSteps uses shared scale, palette and RNG. Never interleave two generators.
  pending = pending.then(async () => {
    if (id !== revision) return;
    try {
      if (lost) throw new Error('WebGL 已断开，请刷新预览页。');
      let map = source.map;
      if (!map) {
        const file = await source.getFile();
        name = source.name = file.name;
        if (!/\.js$/i.test(name)) throw new Error('请选择 .js 关卡文件。');
        const text = await file.text();
        if (id !== revision) return;
        map = readStageScript(text);
      }
      ensureRenderer();
      releaseMap(); current = source; reload.disabled = !!source.map;
      status('loading', `${name} · 正在生成地图…`);
      const next = await buildBoardBatched(Number(HASH.seed) || 1, 0, map, stage => {
        if (id !== revision) throw new Error('已改选地图');
        status('loading', `${name} · ${stage}`);
      });
      if (id !== revision) { disposeBoard(next); return; }
      board = next; R.scene.add(board.group); lightBoard(board, true);
      LT.beaconMul = board.bio.beacon || 1; LT.shadowsAt = -1; SH.uTime.value = 0;
      CAM.dist = Math.max(90, board.wbh * 2 + 20); measureOverview();
      if (!keepView || overview) home();
      if (!modelMode) { drawMap(0); canvas.style.visibility = ''; } fitButton.disabled = motion.disabled = false; invalidate();
      status('ready', `${source.map ? '内置' : '本地'} · ${mapName(map) || name} · ${board.bio.key} · 种子 ${board.seed} · ${board.routes.length} 条路线 · ${board.pads.length} 个塔位 · ${board.bridges.length} 座桥`);
    } catch (error) {
      if (id === revision) status('error', `${name}：${error.message || error}`);
    }
  });
}
const reselect = initPreviewFiles(openSource, msg => { setMode(false); status('error', msg); });
reload.onclick = () => { if (current?.fresh) openSource(current, true); else reselect(current?.name); };
fitButton.onclick = home;

// Pan/zoom in the ground plane, without the game's playable-area camera limits.
function shiftView(dx, dy) {
  const unit = CAM.base / (CAM.zoom * R.cssH), u = dx * unit, v = dy * unit / Math.sin(CAM.elev);
  const c = Math.cos(CAM.yaw), s = Math.sin(CAM.yaw);
  CAM.x = clamp(CAM.x - c*u - s*v, -board.wbh, board.wbh);
  CAM.z = clamp(CAM.z + s*u - c*v, -board.wbh, board.wbh);
}
let drag = null;
canvas.oncontextmenu = e => e.preventDefault();
canvas.onpointerdown = e => {
  if (!(modelMode ? studio : board) || drag || ![0,1,2].includes(e.button)) return;
  e.preventDefault(); canvas.setPointerCapture(e.pointerId);
  drag = { id:e.pointerId, x:e.clientX, y:e.clientY, orbit:e.button !== 0 || e.shiftKey || e.altKey };
};
canvas.onpointermove = e => {
  if (!(modelMode ? studio : board) || drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (modelMode) studio.orbit(dx,dy);
  else if (drag.orbit) {
    CAM.yaw = (CAM.yaw - dx * .007 + TAU) % TAU;
    CAM.elev = clamp(CAM.elev + dy * .0055, 18 * PI / 180, 75 * PI / 180);
  } else shiftView(dx, dy);
  drag.x = e.clientX; drag.y = e.clientY; if (!modelMode) overview = false; invalidate();
};
canvas.onlostpointercapture = () => { drag = null; };
canvas.addEventListener('wheel', e => {
  if (!(modelMode ? studio : board)) return;
  e.preventDefault(); const prev = CAM.zoom, delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? R.cssH : 1);
  if (modelMode) { studio.scale(delta); invalidate(); return; }
  CAM.zoom = clamp(prev * Math.exp(-delta * .0015), fitZoom * .65, Math.max(4, fitZoom));
  const k = 1 - CAM.zoom / prev;
  shiftView((e.clientX - R.cssW / 2) * k, (e.clientY - R.cssH / 2) * k); overview = false; invalidate();
}, { passive:false });
window.addEventListener('resize', () => {
  if (!initialized || lost) return;
  resizeRenderer(); invalidate(); if (board) { measureOverview(); if (overview) home(); else invalidate(); }
});
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ++revision; lost = true; stopFrames(); document.querySelector('#model-info').textContent = 'WebGL 已断开，请刷新页面。'; status('error', 'WebGL 上下文丢失，请刷新页面并重新选择地图。'); });
if (HASH.inspect) window.__mapPreview = { get model() { return studio?.inspect(); }, get board() { return board; }, get time() { return SH.uTime.value; } };
