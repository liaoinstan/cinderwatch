// HTML title screen and data-driven hero picker. The battle owns startup and simulation.
function initMainMenu(onDeploy) {
  const get = id => document.getElementById(id);
  const menu = get('main-menu'), screens = ['menu-title', 'menu-heroes', 'menu-exit'].map(get);
  const start = get('menu-start'), settings = get('menu-settings'), quit = get('menu-quit');
  const deploy = get('hero-deploy'), portrait = get('hero-portrait');
  const list = get('hero-options');
  const heroes = Object.values(SOLDIER).filter(def => def.hero);
  const portraits = new Map();
  let chosen = heroes.find(def => def.id === BATTLE_DEFAULTS.heroId) ?? heroes[0];
  let locked = false;

  function name(def) {
    return (I18N.lang.startsWith('zh') ? def.name : def.enName) || def.name || def.id;
  }

  function drawProfile() {
    if (!chosen) return;
    const profile = chosen.profile?.[I18N.lang] ?? chosen.profile?.en ?? chosen.profile?.zh;
    get('hero-name').textContent = name(chosen);
    get('hero-role').textContent = profile?.role ?? '';
    get('hero-story').textContent = profile?.story ?? '';
    get('hero-health').textContent = chosen.hp ?? '-';
    get('hero-attack').textContent = chosen.dmg ?? '-';
    get('hero-speed').textContent = chosen.spd ?? '-';
    const [width, height] = PX.iconSize(chosen.id);
    portrait.hidden = !width;
    if (!width) return;
    if (!portraits.has(chosen.id)) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      PX.icon(canvas.getContext('2d'), chosen.id, 0, 0, 1);
      portraits.set(chosen.id, canvas.toDataURL());
    }
    portrait.src = portraits.get(chosen.id);
  }

  const buttons = heroes.map(def => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hud-plate hud-button';
    button.onclick = () => { chosen = def; updateSelection(); };
    list.append(button);
    return button;
  });

  function updateSelection() {
    buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(heroes[index] === chosen)));
    drawProfile();
  }

  function translate() {
    translateUI(menu);
    get('menu-english-title').hidden = !I18N.lang.startsWith('zh');
    buttons.forEach((button, index) => { button.textContent = name(heroes[index]); });
  }

  function show(index, focus) {
    screens.forEach((screen, i) => { screen.hidden = i !== index; });
    focus?.focus();
  }

  start.onclick = () => { updateSelection(); show(1, buttons[heroes.indexOf(chosen)] ?? get('hero-back')); };
  settings.onclick = () => BATTLE_SETTINGS.openFromMenu(settings, translate);
  quit.onclick = () => show(2, get('menu-exit-back'));
  get('hero-back').onclick = () => show(0, start);
  get('menu-exit-back').onclick = () => show(0, quit);
  menu.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || locked || BATTLE_SETTINGS.active) return;
    if (!screens[1].hidden) show(0, start);
    else if (!screens[2].hidden) show(0, quit);
  });
  deploy.onclick = () => {
    if (locked || !chosen) return;
    locked = true;
    menu.inert = true;
    onDeploy(menu, chosen.id);
  };
  get('hero-profile').hidden = !chosen;
  get('hero-empty').hidden = !!chosen;
  deploy.disabled = !chosen;
  translate();
  menu.hidden = false;
  show(0, start);
}
