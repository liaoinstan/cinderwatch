// The title is already usable before this optional scene takes a frame. This
// owner is stopped before the battlefield acquires the same renderer/canvas.
function startMenuShowcase(menu, shot, ensureRenderer, feedback) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches) return null;
  const oldCamera = { ...CAM }, oldRng = soupRng;
  let board, cast, build, request = 0, last = 0, time = 0, stopped = false, dirty = true;
  let sampleMs = 0, frames = 0, slowWindows = 0, warmUntil = 0;
  const hidden = [], adjustQuality = createQualityGovernor();
  let initialQuality, initialLite, initialShadow;
  let live = false, leaving = false;

  function frameShot() {
    if (R.cssW !== innerWidth || R.cssH !== innerHeight) resizeRenderer();
    const c = shot.camera, p = pathAt(board.routes[0], board.cross.s + c.roadOffset, {}), aspect = R.dw/R.dh;
    CAM.yaw = c.yaw; CAM.elev = c.elev;
    // Frame the near bank to the right of the menu, not the centre of the bridge.
    CAM.zoom = c.zoom * Math.max(1, aspect/2);
    CAM.x = p.x-Math.cos(c.yaw)*c.shift; CAM.z = p.z+Math.sin(c.yaw)*c.shift; CAM.y = p.y+c.height;
    projectBoardCamera(board); updateViewBounds(); cast.frameBounds();
    // This is a fixed shot: upload its focus map only on framing changes.
    updateFocusMap(stamp => { stamp(p.x, p.z, 4); stamp(shot.tower.x, shot.tower.z, 4); });
    // Fixed shot: update light/shadow framing only when the camera changes.
    updateLights(0, time, CAM.x, CAM.z); collectMistLights(); dirty = false;
  }
  function activate(b) {
    board = b; build = null;
    cast = createRoadCast(b,shot); R.scene.add(b.group);
    setBiomeLook(b,true); LT.beaconOn = 0; LT.envSrc = b.env.slice(0,LT.env.length); LT.envK = 1;
    // Keep battle-only lights out of the shader loops, and skip unused FX draws.
    for (const obj of [LT.beacon, ...LT.towers, ...LT.spots.map(s => s.l), ...LT.flashes.map(f => f.l),
      ...LT.torches.map(t => t.l), FX.alpha.mesh, FX.decals.mesh]) {
      if (obj.visible) { obj.visible = false; hidden.push(obj); }
    }
    R.fade = 1; frameShot();
  }
  function draw(dt) {
    beginParts(); FX.add.begin(); FX.segs.begin();
    for (const f of board.fires) {
      FX.add.push(f.x, f.y, f.z, f.size, f.size * 1.55, 0, 1, 3.3, 3.3, 3.3, 1, 1, f.x, 0, 0);
      FX.add.push(f.x, f.y + .12, f.z, f.size * 3.7, f.size * 3.7, 0, 0, 1, .5, .16, .18, 2, 0, 0, 0);
    }
    cast.draw(dt);
    FX.segs.mesh.visible = FX.segs.n > 0;
    if (FX.segs.mesh.visible) FX.segs.end();
    FX.add.end(); endParts();
    renderFrame(false);
  }
  function schedule() { if (!stopped && !request && !document.hidden) request = requestAnimationFrame(frame); }
  function frame(now) {
    request = 0;
    if (stopped || document.hidden) return;
    try {
      if (!board) {
        if (!build) {
          ensureRenderer();
          if (R.renderer.getContext().isContextLost()) throw new Error('Main graphics context is still lost');
          initialQuality = R.quality; initialLite = R.lite; initialShadow = LT.moon.shadow.mapSize.x;
          ensureInfantryRigs(); ensureInfantryItems();
          for (const id of new Set(shot.guardPosts.map(post => post.unit))) SOLDIER[id].initKit?.();
          for (const id of new Set(shot.monsters.roster.map(role => role.unit))) MON[id].initKit?.();
          build = boardSteps(shot.map.foliageSeed,0,shot.map,b => shot.decorate(b));
        } else {
          const deadline = performance.now() + 4;
          do {
            const next = build.next();
            if (next.done) { activate(next.value); break; }
          } while (performance.now() < deadline);
        }
      }
      if (board && (!last || now-last >= FRAME_MIN_MS)) {
        const elapsed = last ? now-last : 0, dt = Math.min(.05,elapsed/1000); last = now;
        if (dirty) frameShot();
        time += dt; R.frameDt = dt; SH.uTime.value = time;
        cast.tick(dt); draw(dt);
        if (!live) { live = true; menu.setAttribute('data-live',''); feedback.live(); warmUntil = performance.now() + 2500; }
        // Not a frame limiter: stop entirely if the foreground UI remains slow
        // through two sampling windows. Ignore first-draw/shader warm-up.
        if (!leaving && now>warmUntil && elapsed) {
          sampleMs += elapsed; frames++;
          if (sampleMs >= 2000) {
            const ms = sampleMs/frames, before = R.quality;
            slowWindows = ms > 52 ? slowWindows + 1 : 0;
            if (slowWindows >= 2) { stop(); return; }
            adjustQuality(ms, sampleMs / 1000);
            if (R.quality !== before) dirty = true;
            sampleMs = frames = 0;
          }
        }
      }
      schedule();
    } catch (error) { CWDiag.failure('showcase', error); console.warn('Title scene unavailable',error); stop(); if (!leaving) feedback.unavailable(); }
  }
  function visibility() {
    cancelAnimationFrame(request); request = last = sampleMs = frames = slowWindows = 0;
    if (!document.hidden) { dirty = true; warmUntil = performance.now()+1500; schedule(); }
  }
  function resize() { dirty = true; }
  function preference() { if (motion.matches) stop(); }
  function lost(e) { e.preventDefault(); stop(); if (!leaving) feedback.unavailable(); }
  const canvas = document.getElementById('gl');
  function stop() {
    if (stopped) return;
    stopped = true; cancelAnimationFrame(request); build?.return(); build = null; cast = null;
    document.removeEventListener('visibilitychange',visibility); window.removeEventListener('resize',resize);
    motion.removeEventListener('change',preference); canvas.removeEventListener('webglcontextlost',lost);
    menu.removeAttribute('data-live');
    if (board) {
      for (const obj of hidden) obj.visible = true;
      hidden.length = 0;
      FX.segs.mesh.visible = true;
      FX.add.begin(); FX.segs.begin(); FX.add.end(); FX.segs.end();
      beginParts(); endParts();
      disposeBoard(board); board = null; R.renderer.renderLists.dispose();
      if (R.quality !== initialQuality) { R.quality = initialQuality; resizeRenderer(); }
      if (R.lite !== initialLite) {
        R.lite = initialLite; LT.moon.shadow.mapSize.set(initialShadow, initialShadow);
        LT.moon.shadow.map?.dispose(); LT.moon.shadow.map = null;
      }
      LT.envSrc = []; LT.envK = 0; LT.beaconOn = 1; LT.shadowsAt = -1;
      SH.uTime.value = R.fade = R.frameDt = 0;
    }
    Object.assign(CAM,oldCamera); Object.assign(COL,COL0); soupRng = oldRng;
  }
  document.addEventListener('visibilitychange',visibility); window.addEventListener('resize',resize);
  motion.addEventListener('change',preference); canvas.addEventListener('webglcontextlost',lost);
  // Yield a paint for the HTML controls even on a cold graphics driver.
  if (!document.hidden) request = requestAnimationFrame(() => { request = 0; schedule(); });
  return { depart() { leaving = true; if (!live) stop(); }, stop };
}
