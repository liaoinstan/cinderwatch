// Paused settings dialog and persistent camera preferences. No work on the render loop.
const BATTLE_SETTINGS = (() => {
  const storageKey = 'cinderwatch.cameraControls';
  const axes = ['pan', 'yaw', 'orbit'];
  const camera = { pan: 1, yaw: 1, orbit: 1 };
  let dialog, gear, tabs, byId, activeTab, wasPaused;

  function writeCamera() {
    try { localStorage.setItem(storageKey, JSON.stringify(camera)); } catch (e) {}
  }

  function updateRange(axis) {
    const value = Math.round(camera[axis] * 100);
    byId(`settings-${axis}`).value = value;
    byId(`settings-${axis}-value`).value = `${value}%`;
  }

  function translate() {
    gear.title = T('settingsTitle');
    gear.setAttribute('aria-label', gear.title);
    for (const el of dialog.querySelectorAll('[data-ui-text]')) el.textContent = T(el.dataset.uiText);
    const name = G.B.custom?.name;
    byId('settings-map').textContent = (typeof name === 'string' ? name : name?.[I18N.lang] || name?.en || name?.zh) || I18N.biome(G.B.bio);
    byId('settings-wave').textContent = T('wave', { n: waveNumber() });
    byId('settings-lives').textContent = `${G.lives} / ${G.maxLives}`;
    byId('settings-kills').textContent = G.slain;
  }

  function hideConfirm() {
    byId('settings-test-win').hidden = false;
    byId('settings-confirm-win').hidden = true;
  }

  function selectTab(index) {
    activeTab = index;
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !active;
    });
    hideConfirm();
  }

  function open(tab = 0) {
    if (dialog.open) return;
    UI.audioGesture();
    wasPaused = G.paused;
    G.paused = true;
    UI.suspendInput();
    translate();
    byId('settings-language').value = I18N.lang;
    byId('settings-sound').checked = !AU.muted;
    byId('settings-fullscreen').hidden = !UI.fullscreenOK();
    byId('settings-fps').checked = UI.showFps;
    byId('settings-test-win').disabled = G.phase !== 'play';
    byId('settings-mouse-help').hidden = UI.touch;
    byId('settings-touch-help').hidden = !UI.touch;
    selectTab(tab);
    dialog.showModal();
    tabs[tab].focus();
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    G.paused = wasPaused;
    UI.suspendInput();
    R.canvas.focus({ preventScroll: true }); // Return Space, Enter and Tab to the battlefield.
  }

  function init() {
    byId = id => document.getElementById(id);
    gear = byId('battle-settings-button');
    dialog = byId('battle-settings');
    for (const key of ['bg', 'bg2', 'bd', 'bdHi', 'tx', 'dim', 'amber', 'dark', 'red']) {
      document.body.style.setProperty(`--hud-${key}`, HUD_COLORS[key]);
    }
    const tablist = dialog.querySelector('[role=tablist]');
    tabs = Array.from(tablist.querySelectorAll('[role=tab]'));
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      for (const axis of axes) if (Number.isFinite(saved?.[axis])) camera[axis] = clamp(saved[axis], .5, 2);
    } catch (e) {}
    for (const axis of axes) {
      updateRange(axis);
      const input = byId(`settings-${axis}`);
      input.addEventListener('input', () => {
        camera[axis] = input.valueAsNumber / 100;
        updateRange(axis);
      });
      input.addEventListener('change', writeCamera);
    }
    byId('settings-reset-camera').onclick = () => {
      for (const axis of axes) { camera[axis] = 1; updateRange(axis); }
      writeCamera();
    };
    const language = byId('settings-language');
    for (const meta of I18N.list()) language.add(new Option(meta.name, meta.code));
    language.onchange = () => { I18N.setLang(language.value); translate(); };
    byId('settings-sound').onchange = e => UI.setMute(!e.target.checked);
    byId('settings-fullscreen').onclick = UI.toggleFull;
    byId('settings-fps').onchange = e => UI.setFps(e.target.checked);
    byId('settings-test-win').onclick = () => {
      byId('settings-test-win').hidden = true;
      byId('settings-confirm-win').hidden = false;
      byId('settings-cancel-win').focus();
    };
    byId('settings-cancel-win').onclick = () => { hideConfirm(); byId('settings-test-win').focus(); };
    byId('settings-accept-win').onclick = () => {
      if (G.phase !== 'play') return;
      close();
      winStageForTest();
    };
    gear.onpointerdown = e => { UI.touch = e.pointerType !== 'mouse'; };
    gear.onclick = () => open();
    byId('settings-return').onclick = close;
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      if (byId('settings-confirm-win').hidden) close();
      else byId('settings-cancel-win').click();
    });
    dialog.addEventListener('contextmenu', e => e.preventDefault());
    tabs.forEach((tab, index) => { tab.onclick = () => selectTab(index); });
    tablist.addEventListener('keydown', e => {
      let index;
      if (e.key === 'ArrowLeft') index = (activeTab + tabs.length - 1) % tabs.length;
      else if (e.key === 'ArrowRight') index = (activeTab + 1) % tabs.length;
      else if (e.key === 'Home') index = 0;
      else if (e.key === 'End') index = tabs.length - 1;
      else return;
      e.preventDefault();
      selectTab(index);
      tabs[index].focus();
    });
    translate();
    gear.hidden = false;
  }

  return { init, open, camera, get active() { return !!dialog?.open; } };
})();
