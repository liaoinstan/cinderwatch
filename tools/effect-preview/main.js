// Standalone host: the same studio is also mounted by the map/model preview.
const el=id=>document.getElementById(id);
function startEffectPreview() {
  initRenderer(); resizeRenderer(); initLights(); initFX();
  const studio=createEffectStudio(el,location.hash.slice(1)); studio.enter();
  let request=0, previous, lost=false;
  function draw(now) {
    studio.draw(previous===undefined?0:Math.min(.05,(now-previous)/1000)); previous=now;
    request=requestAnimationFrame(draw);
  }
  function schedule() {
    cancelAnimationFrame(request); previous=undefined;
    if(!document.hidden && !lost) request=requestAnimationFrame(draw);
  }
  window.ondragover=e=>e.preventDefault(); window.ondrop=e=>{e.preventDefault();studio.openFile(e.dataTransfer.files[0]);};
  el('gl').addEventListener('wheel',e=>{e.preventDefault();studio.scale(e.deltaY);},{passive:false});
  window.onresize=resizeRenderer; document.addEventListener('visibilitychange',schedule);
  el('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;schedule();el('status').textContent='WebGL 已断开，请刷新页面。';});
  schedule();
}
try {startEffectPreview();} catch(e){el('status').textContent='启动失败：'+e.message;throw e;}
