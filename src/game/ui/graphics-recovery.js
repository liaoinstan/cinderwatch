// The battle owns the clock and state; Three restores its own GL caches. Don't rebuild the board or run step(0).
function installBattleRecovery(canvas, clock) {
  const dialog = document.getElementById('graphics-recovery'), message = document.getElementById('graphics-message');
  let active = false, wasPaused, probe = 0;
  function lost(event) {
    event?.preventDefault();
    if (!active && CWDiag.lastSaved?.status === 'failed') return; // Never restart a fatally stopped JS loop.
    cancelAnimationFrame(probe); probe = 0;
    if (!active) {
      active = true; wasPaused = G.paused;
      clock.suspend(); G.paused = true; canvas.inert = true; UI.suspendInput();
      translateUI(dialog); dialog.showModal();
    }
    message.textContent = T('graphicsWait'); CWDiag.graphics(true, 'battle.graphics-paused');
  }
  function restored() {
    if (!active || probe) return;
    // Run after all restore listeners (including the vendor renderer); there is only one pending probe.
    probe = requestAnimationFrame(() => {
      probe = 0;
      try {
        useCompatibilityLights();
        LT.shadowsAt = -1; R.forceSceneRender = 1;
        R.playTex.needsUpdate = R.focusTex.needsUpdate = true;
        applyCamera(); renderFrame(); verifyRestoredFrame(R.renderer);
      } catch (error) {
        message.textContent = T('graphicsFailed'); CWDiag.failure('battle.graphics-probe', error);
        CWDiag.graphics(true, 'battle.graphics-recovery-failed'); return;
      }
      active = false; G.paused = wasPaused; canvas.inert = false; dialog.close();
      CWDiag.graphics(false, 'battle.graphics-resumed'); clock.resume();
    });
  }
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  dialog.oncancel = event => event.preventDefault();
  document.getElementById('graphics-reload').onclick = () => {
    CWDiag.graphics(true, 'battle.graphics-manual-reload'); location.reload();
  };
  return { lost, get blocked() { return active; } };
}
