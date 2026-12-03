// Benchmark page only. Set defaults before 90-main chooses a map or starts its rAF loop.
const useBenchPanel = !HASH.batch && !HASH.play;
const benchLoadMode = HASH.loader || (useBenchPanel ? 'batched' : 'sync');
for (const m of CUSTOM_MAPS) {
  m.batchInitialBuild = ['batched','tuned'].includes(benchLoadMode);
  m.buildVariant = benchLoadMode;
}
if (useBenchPanel) {
  HASH.map ??= 'bench20'; HASH.seed ??= '4'; HASH.manual = '1'; HASH.noscale = '1';
  window.addEventListener('cw-ready', () => {
    if (!window.__cw) return; // Preserve the normal WebGL boot error screen.
    const el = id => document.getElementById('bench-' + id);
    const panel=el('panel'), map=el('map'), scenario=el('case'), start=el('start'), save=el('save'), out=el('result');
    const info=baseline.info(), frames=600, warmup=24, people=el('population');
    if([...people.options].some(o=>o.value===HASH.people))people.value=HASH.people;
    let record=null, running=false;
    map.value=info.map;
    const loader=el('loader');loader.value=benchLoadMode;
    const timing=info.load;
    el('load-report').textContent=`建图 ${(timing.wallMs/1000).toFixed(2)} 秒 · 最长连续工作 ${Math.round(timing.maxSliceMs)} ms · ${timing.slices} 批；地形 ${info.chunksPerSide}×${info.chunksPerSide} 块，每块 ${info.chunkSize}×${info.chunkSize} 世界单位`;
    const ops=el('load-ops');
    if(timing.slowest){
      ops.querySelector('pre').textContent=timing.slowest.map(s=>`第 ${s.batch} 批：${s.ms.toFixed(1)} ms\n  ${s.op}：${s.opMs.toFixed(1)} ms`).join('\n');
      ops.querySelector('summary').textContent=`最慢的 5 批 · 超过 50 ms 共 ${timing.over50} 批`;
    }else ops.hidden=true;
    // Same-tab comparison only, never compare different maps/seeds/revisions.
    try {
      const key=`cw.load.v3.${info.chunkSize}.${info.map}.${HASH.seed}`, saved=JSON.parse(sessionStorage.getItem(key)||'{}');
      saved[benchLoadMode]=[timing.wallMs,timing.maxSliceMs];sessionStorage.setItem(key,JSON.stringify(saved));
      const lines=Object.entries({batched:'原分批',tuned:'细分批'}).filter(([id])=>saved[id]).map(([id,label])=>`${label}：${(saved[id][0]/1000).toFixed(2)} 秒 / 最长 ${saved[id][1].toFixed(0)} ms`);
      el('load-compare').textContent=lines.length===2 ? lines.join('；') : '切换首次建图方案，可对照本页签最近两种分批结果。';
    }catch {el('load-compare').textContent='当前浏览器未启用页签记录。';}
    if ([...scenario.options].some(o=>o.value===HASH.preset)) scenario.value=HASH.preset;
    const scalable=()=>['combat','dense'].includes(scenario.value.split(':')[0]);
    const target=()=>scalable()?Number(people.value):200;
    function describe(){
      people.parentElement.hidden=!scalable();people.disabled=!scalable();
      const mode=scenario.value.split(':')[0], pop=benchPopulation(mode,target());
      const note=mode==='guard-check'?'200 人行为诊断，不用于测帧率。':!pop.total?'无战斗单位':
        `${pop.enemies} 敌军 + ${pop.allies} 友军`+(mode==='combat'?'，双箭塔双炮塔，阵亡后补兵':'');
      el('hint').textContent=note+` · 预热 ${warmup} 帧，采样 ${frames} 帧。请保持窗口在前台。`;
    }
    for(const ev of ['pointerdown','pointerup','pointermove','pointercancel','touchstart','touchmove','touchend','wheel','keydown','keyup','dblclick'])
      panel.addEventListener(ev,e=>e.stopPropagation());
    map.onchange=loader.onchange=()=>{
      const url=new URL(location.href); url.hash=new URLSearchParams({map:map.value,seed:HASH.seed,preset:scenario.value,people:people.value,loader:loader.value}).toString();
      location.replace(url.href); location.reload();
    };
    scenario.onchange=people.onchange=()=>{record=null;save.disabled=true;out.textContent='场景已选择，点击开始测试。';describe();};
    start.onclick=async()=>{
      if(running)return;
      running=true;record=null;start.disabled=save.disabled=loader.disabled=map.disabled=scenario.disabled=people.disabled=true;
      const [mode,rawSpeed]=scenario.value.split(':');
      out.textContent='测试中，请勿切换标签页或调整窗口大小…';
      try {
        if(mode==='guard-check'){
          const r=await baseline.guardCheck(Number(rawSpeed),frames,warmup), s=r.snapshots.at(-1);
          record={date:new Date().toISOString(),info:baseline.info(),frames,warmup,result:r};
          out.textContent=`行为诊断完成（不测帧率）\n炮击击杀 ${r.blastKills}；持续追同一目标至少 1 秒、前进不足预期 25%：${r.stalledUnits} 名士兵\n末次快照：${s.waiting} 人无活目标；其中 ${s.noLocalEnemy} 人防区内无敌，${s.nearSlotWaiting} 人贴近集结位。`;
          return;
        }
        const r=await baseline.run(mode,Number(rawSpeed),frames,warmup,target());
        record={date:new Date().toISOString(),info:baseline.info(),frames,warmup,result:r};
        out.textContent=`完成 · 约 ${Math.round(1000/r.interval.p50)} FPS（按帧间隔中位数）\n存活：${r.enemies} 敌军 / ${r.allies} 友军；最少同屏 ${r.minVisible} 人\n较慢帧间隔（P95）：${r.interval.p95} ms\n游戏更新 / 渲染提交（P95）：${r.step.p95} / ${r.submit.p95} ms\n本次打开地图的建图耗时：${(info.buildMs/1000).toFixed(2)} 秒`;
        out.textContent+=`\n超过 25 ms 的帧：${r.slowOver25}/${frames}；超过 50 ms：${r.slowOver50}`;
        if(r.events)out.textContent+=`\n阵亡（敌/友）：${r.events.enemyDeaths}/${r.events.allyDeaths}；补入：${r.events.enemyReplacements}/${r.events.allyReplacements}\n在飞箭/炮峰值：${r.events.peakArrows}/${r.events.peakShells}；有活单位离开镜头：${r.offscreenFrames} 帧`;
      }catch(e){out.textContent='测试未完成：'+(e.message||e)+'。可重试或刷新页面。';}
      finally{running=false;start.disabled=loader.disabled=map.disabled=scenario.disabled=false;people.disabled=!scalable();save.disabled=!record;start.textContent='重新测试';}
    };
    save.onclick=()=>{if(!record)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
      a.href=url;a.download=`cinderwatch-${info.map}-${record.result.mode}-${record.result.population?.total??200}人-${record.result.speed}x.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    describe();out.textContent='已就绪，点击开始测试。';panel.hidden=false;
    R.fade=1;applyCamera();step(1/60);renderFrame();UI.draw(); // Preview only; do not start a competing game loop.
  },{once:true});
}
