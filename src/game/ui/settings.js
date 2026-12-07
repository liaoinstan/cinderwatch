// Shared settings for the title screen and the paused battlefield.
const BATTLE_SETTINGS = (() => {
  const storageKey = 'cinderwatch.cameraControls';
  const axes = ['pan', 'yaw', 'orbit'];
  const camera = { pan: 1, yaw: 1, orbit: 1 };
  let dialog, gear, tabs, byId, activeTab, wasPaused, menuTrigger, menuTranslate;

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
    translateUI(dialog);
    if (!G.B || menuTrigger) { byId('settings-return').textContent = T('menuBack'); return; }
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
    dialog.querySelector('.settings-content').scrollTop = 0;
    hideConfirm();
  }

  function open(tab = 0, trigger = null, onLanguage = null) {
    if (dialog.open) return;
    menuTrigger = trigger;
    menuTranslate = onLanguage;
    const inBattle = !trigger;
    dialog.dataset.source = inBattle ? 'battle' : 'menu';
    if (inBattle) {
      UI.audioGesture();
      wasPaused = G.paused;
      G.paused = true;
      UI.suspendInput();
    }
    translate();
    byId('settings-paused').hidden = !inBattle;
    tabs[0].hidden = tabs[3].hidden = !inBattle;
    byId('settings-language').value = I18N.lang;
    byId('settings-sound').checked = !AU.muted;
    byId('settings-fullscreen').hidden = !UI.fullscreenOK();
    byId('settings-fps').checked = UI.showFps;
    byId('settings-test-win').disabled = G.phase !== 'play';
    const touch = inBattle ? UI.touch : matchMedia('(pointer: coarse)').matches;
    byId('settings-mouse-help').hidden = touch;
    byId('settings-touch-help').hidden = !touch;
    selectTab(tab);
    dialog.showModal();
    tabs[tab].focus();
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    if (menuTrigger) {
      menuTrigger.focus();
      menuTrigger = menuTranslate = null;
    } else {
      G.paused = wasPaused;
      UI.suspendInput();
      R.canvas.focus({ preventScroll: true });
    }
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
      AU.setMuted(localStorage.getItem('cinderwatch.muted') === '1');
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
    language.onchange = () => { I18N.setLang(language.value); translate(); PARTY_PANEL.sync(); menuTranslate?.(); };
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
      const visible = tabs.filter(tab => !tab.hidden);
      const current = visible.indexOf(tabs[activeTab]);
      let next;
      if (e.key === 'ArrowLeft') next = (current + visible.length - 1) % visible.length;
      else if (e.key === 'ArrowRight') next = (current + 1) % visible.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = visible.length - 1;
      else return;
      e.preventDefault();
      const index = tabs.indexOf(visible[next]);
      selectTab(index);
      tabs[index].focus();
    });
    translate();
  }

  return {
    init, open, camera,
    openFromMenu: (trigger, translateMenu) => open(1, trigger, translateMenu),
    showBattleButton: () => { gear.hidden = false; },
    get active() { return !!dialog?.open; },
  };
})();
