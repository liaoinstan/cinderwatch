// ============================================================================
// game/rules/director.js — 故事演出与镜头导演编排系统 (Story & Cutscene Director)
// 让关卡脚本 (src/content/stages/*.js) 可以用极简的 async/语义化接口表达剧情、运镜与特殊事件
//
// 【关卡 story 可用事件钩子】
// - onStart(dir, first)     : 关卡战斗正式打响时触发
// - onWaveStart(dir, globalWave, waveInStage) : 号角响起时触发；第二个参数是全局波次，第三个是关内波次（普通关 1..5，测试关可配置）
// - onBossSpawn(dir, boss)  : 首领单位生成登场时触发
// - onLeak(dir, mon, gate)  : 魔物突破某座城门时触发
// - onVictory(dir)          : 击败关底首领守住防线时触发
// - onDefeat(dir)           : 烽火熄灭防守失败时触发
//
// 故事内部可用 await 串联演出；emit 不等待钩子返回的 Promise，战斗仍继续。
// 【导演工具 dir 可用方法】
// - await dir.say(speaker, text, dur)       : 弹出底部带角色名的剧情字幕框
// - await dir.focusCam(x, z, { dur, zoom }) : 平滑推镜聚焦到指定世界坐标
// - dir.releaseCam()                        : 提前交回镜头控制权
// - await dir.wait(sec)                     : 协程等待指定秒数
// - dir.shake(amt) / dir.slowmo(sec)        : 屏幕震动 / 慢动作特写
// - dir.spawnSquad(type, { cave, count })   : 从指定洞口/路线额外刷出一支剧情伏兵
// ============================================================================

const DIRECTOR = (() => {
  const st = {
    story: null,
    dialog: null,
    queue: [],
    cam: null,
    timers: [],
  };

  function _loc(val) {
    if (!val) return '';
    if (typeof val === 'string') return val;
    const lang = (typeof I18N !== 'undefined' && I18N.lang) || 'zh';
    return val[lang] || val.zh || val.en || Object.values(val)[0] || '';
  }

  function bindStage(stageDef) {
    st.story = (stageDef && stageDef.story) ? stageDef.story : null;
    st.dialog = null;
    st.queue.length = 0;
    st.cam = null;
    st.timers.length = 0;
  }

  // 显示带说话人名字的剧情字幕框，返回 Promise 支持 async/await 剧本串联
  function say(speaker, text, dur = 4.0) {
    return new Promise(resolve => {
      const item = { speaker, text, dur, t: 0, resolve };
      if (!st.dialog) st.dialog = item;
      else st.queue.push(item);
    });
  }

  // 平滑推拉镜头聚焦到地图指定世界坐标 (x, z)
  function focusCam(x, z, opts = {}) {
    const dur = opts.dur === undefined ? 1.8 : opts.dur;
    return new Promise(resolve => {
      st.cam = { x, z, zoom: opts.zoom || 1.25, t: 0, dur, hold: !!opts.hold, resolve };
    });
  }

  function releaseCam() {
    if (st.cam && st.cam.resolve) st.cam.resolve();
    st.cam = null;
  }

  function wait(sec) {
    return new Promise(resolve => { st.timers.push({ t: sec, resolve }); });
  }

  function shake(amt = 0.5) {
    FX.shake = Math.min(1.2, FX.shake + amt);
  }

  function slowmo(sec = 1.0) {
    G.slowmo = Math.max(G.slowmo || 0, sec);
  }

  // 在指定洞口或路线刷出一支剧情增援/偷袭小队
  function spawnSquad(type, opts = {}) {
    const B = G.B; if (!B || !MON[type]) return;
    let rIdx = opts.route || 0;
    if (opts.cave && B.routes) {
      const found = B.routes.findIndex(r => r.caveId === opts.cave);
      if (found >= 0) rIdx = found;
    }
    const count = opts.count || 4, gap = opts.gap || 0.45, hpMul = opts.hpMul || (1 + 0.22 * G.level);
    for (let i = 0; i < count; i++) {
      G.queue.push({ t: G.waveT + i * gap, type, hpMul, level:opts.level, route: rIdx });
    }
    G.queue.sort((a, b) => a.t - b.t);
    G.spawning = true;
  }

  function emit(eventName, a, b) {
    if (!st.story || typeof st.story[eventName] !== 'function') return;
    const failed = e => { CWDiag.failure('story.' + eventName, e); console.error('[Director]', e); };
    try { st.story[eventName](api, a, b)?.catch?.(failed); } catch (e) { failed(e); }
  }

  function update(dt) {
    for (let i = st.timers.length - 1; i >= 0; i--) {
      st.timers[i].t -= dt;
      if (st.timers[i].t <= 0) { const fn = st.timers[i].resolve; st.timers.splice(i, 1); fn(); }
    }
    if (st.dialog) {
      st.dialog.t += dt;
      if (st.dialog.t >= st.dialog.dur) {
        const done = st.dialog.resolve;
        st.dialog = st.queue.shift() || null;
        if (done) done();
      }
    }
    if (st.cam && !st.cam.hold) {
      st.cam.t += dt;
      if (st.cam.t >= st.cam.dur) {
        const done = st.cam.resolve;
        st.cam = null;
        if (done) done();
      }
    }
  }

  function clear() {
    st.dialog = null;
    st.queue.length = 0;
    st.cam = null;
    st.timers.length = 0;
  }

  const api = {
    get dialog() { return st.dialog ? { speaker: _loc(st.dialog.speaker), text: _loc(st.dialog.text), t: st.dialog.t, dur: st.dialog.dur } : null; },
    get cam() { return st.cam; },
    bindStage,
    clear,
    say,
    focusCam,
    releaseCam,
    wait,
    shake,
    slowmo,
    spawnSquad,
    awardObjectiveXp,
    emit,
    update,
  };
  return api;
})();
