// HTML title screen and data-driven hero picker. The battle owns startup and simulation.
function initMainMenu(onDeploy) {
  const get = id => document.getElementById(id);
  const menu = get('main-menu'), screens = ['menu-title', 'menu-heroes', 'menu-exit'].map(get);
  const start = get('menu-start'), settings = get('menu-settings'), quit = get('menu-quit');
  const deploy = get('hero-deploy'), portrait = createHeroPortrait(get('hero-portrait'), true);
  const list = get('hero-options'), compact = get('hero-choice');
  const heroes = Object.values(SOLDIER).filter(def => def.hero)
    .sort((a,b)=>(a.heroOrder ?? Infinity)-(b.heroOrder ?? Infinity));
  let chosen = heroes.find(def => def.id === BATTLE_DEFAULTS.heroId) ?? heroes[0];
  let locked = false, inView = true;
  function syncPortrait() {
    portrait.select(!menu.hidden && inView && !screens[1].hidden ? chosen?.id : null);
  }
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting; syncPortrait();
  }, {root:get('hero-reading')});
  observer.observe(get('hero-portrait').parentElement);

  function name(def) {
    return (I18N.lang.startsWith('zh') ? def.name : def.enName) || def.name || def.id;
  }

  function drawProfile() {
    if (!chosen) return;
    const profile = chosen.profile?.[I18N.lang] ?? chosen.profile?.en ?? chosen.profile?.zh;
    get('hero-name').textContent = name(chosen);
    get('hero-role').textContent = profile?.role ?? '';
    get('hero-story').textContent = profile?.story ?? '';
    get('hero-traits').textContent = profile?.traits ?? '';
    const s=chosen.stats, weapon=chosen.basicAttack;
    get('hero-health').textContent=s.maxHp;
    get('hero-attack').textContent=s.attackPower;
    get('hero-speed').textContent=s.moveSpeed;
    const rates=get('hero-rates'); rates.replaceChildren();
    const parts=chosen.passive?.parts ?? [chosen.passive];
    for(const [key,stat,uses] of [
      ['Melee','meleeSpeed',!weapon || weapon.kind==='melee' || weapon.sidearm],
      ['Ranged','rangedSpeed',weapon?.kind==='bow'],
      ['Cast','castSpeed',weapon?.kind==='spell' || parts.some(p=>p?.nextSpell && p.castTime>0)]
    ]) if(uses){
      const row=document.createElement('span'), label=document.createElement('small');
      label.textContent=T('menuHero'+key); row.dataset.stat=stat;
      row.append(label,s[stat]+'×'); rates.append(row);
    }
    for (const [id,k] of [['PhysRes','physicalResist'],['MagicRes','magicResist'],['SlowRes','slowResist']]) get('hero-'+id).textContent=Math.round(s[k]*100)+'%';
    get('hero-Regen').textContent=s.regenFlat+(s.regen ? ' + '+Number((s.regen*100).toFixed(2))+'%' : '');
    get('hero-timing').textContent=weapon?.kind==='spell' ? T('menuHeroTiming',{cast:+(weapon.castTime/s.castSpeed).toFixed(2),cd:weapon.cooldown}) : '';
    get('hero-reading').scrollTop = 0;
    syncPortrait();
  }

  const buttons = heroes.map(def => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hud-plate hud-button';
    button.onclick = () => { chosen = def; updateSelection(); };
    list.append(button);
    compact.add(new Option('', def.id));
    return button;
  });

  compact.onchange = () => { chosen = heroes[compact.selectedIndex]; updateSelection(); };

  function updateSelection() {
    if (chosen) compact.value = chosen.id;
    buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(heroes[index] === chosen)));
    drawProfile();
  }

  function translate() {
    translateUI(menu);
    get('menu-english-title').hidden = !I18N.lang.startsWith('zh');
    buttons.forEach((button, index) => { compact.options[index].textContent = button.textContent = name(heroes[index]); });
  }

  function show(index, focus) {
    screens.forEach((screen, i) => { screen.hidden = i !== index; });
    syncPortrait();
    focus?.focus();
  }

  start.onclick = () => {
    updateSelection(); show(1);
    (compact.offsetWidth ? compact : buttons[heroes.indexOf(chosen)] ?? get('hero-back')).focus();
  };
  settings.onclick = () => BATTLE_SETTINGS.openFromMenu(settings, translate);
  quit.onclick = () => show(2, get('menu-exit-back'));
  get('hero-back').onclick = () => show(0, start);
  get('menu-exit-back').onclick = () => show(0, quit);
  menu.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || locked || BATTLE_SETTINGS.active) return;
    if (!screens[1].hidden) show(0, start);
    else if (!screens[2].hidden) show(0, quit);
  });
  function hideMenu() {
    if (menu.hidden) return;
    menu.hidden = true;
    observer.disconnect();
    portrait.dispose();
  }
  deploy.onclick = () => {
    if (locked || !chosen) return;
    locked = true;
    menu.inert = true;
    onDeploy(chosen.id, hideMenu);
  };
  compact.hidden = get('hero-profile').hidden = !chosen;
  get('hero-empty').hidden = !!chosen;
  deploy.disabled = !chosen;
  translate();
  menu.hidden = false;
  show(0, start);
  // Unlock on the first title interaction, even on its background or before opening settings.
  const startSound = e => {
    if (e.isTrusted && !e.repeat && navigator.userActivation?.isActive !== false) UI.audioGesture();
  };
  menu.addEventListener('click', startSound, true);
  menu.addEventListener('keydown', startSound, true);
  AU.unlock(false);
}
