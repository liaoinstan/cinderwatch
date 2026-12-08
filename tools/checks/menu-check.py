"""Verify the title flow, fog/first-frame handoff, and the direct test entry in Chrome."""
import argparse
import base64
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'benchmark'))
from run import browser_profile, chromium_page


def wait(client, expression, timeout=55):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if client.evaluate(expression):
            return
        time.sleep(.05)
    diagnostic = client.evaluate("""({errors:entryErrors, warnings:entryWarnings,
        phase:document.querySelector('#load-title')?.textContent,
        detail:document.querySelector('#load-detail')?.textContent})""")
    raise AssertionError(f'{expression}: {diagnostic}')


def check_focus_mask(client):
    # Exercise the actual GPU pass. At the same off-centre pixel and depth the
    # old instance alpha (.25) must blur just like terrain, unless in focus.
    masks = client.evaluate("""(() => {
      const {R} = __cw, m = R.mats.atmo, u = m.uniforms, r = R.renderer;
      const target = new THREE.WebGLRenderTarget(32, 32, {depthBuffer:false});
      const tex = (v,a=255) => {const t = new THREE.DataTexture(new Uint8Array([v,v,v,a]),1,1);
        t.needsUpdate=true; return t};
      const zero=tex(0), full=tex(255), depth=tex(128), instance=tex(200,64), terrain=tex(200);
      const inputs = {tColor:instance, tDepth:depth, uPlayMap:zero, uFocusMap:zero,
        uPlayArea:new THREE.Vector3(0,0,64), uFocusOrigin:new THREE.Vector3(0,0,64), uInvVP:new THREE.Matrix4()};
      const old = {}, mat = R.fsMesh.material, dst = r.getRenderTarget();
      try {
        for (const [k,v] of Object.entries(inputs)) {old[k]=u[k].value; u[k].value=v;}
        R.fsMesh.material=m; r.setRenderTarget(target);
        const sample=()=>{r.render(R.fsScene,R.fsCam);const p=new Uint8Array(4);
          r.readRenderTargetPixels(target,1,16,1,1,p);return p[3]};
        const outside=sample();u.tColor.value=terrain;const ground=sample();
        u.tColor.value=instance;u.uFocusMap.value=full;return [outside,ground,sample()];
      } finally {
        for (const [k,v] of Object.entries(old)) u[k].value=v;
        R.fsMesh.material=mat; r.setRenderTarget(dst);
        for (const t of [zero,full,depth,instance,terrain,target]) t.dispose();
      }
    })()""")
    assert masks[0] == masks[1] and masks[0] > 240 and masks[2] == 0, masks


def check_menu_layout(client, panel_id):
    # Switch every visible choice, then force overflow: only the body should move.
    assert client.evaluate("""(id => {
      const panel=by(id), hero=id==='menu-heroes', rect=e=>e.getBoundingClientRect();
      const body=panel.querySelector(hero?'.hero-reading':'.settings-content');
      const choices=panel.querySelectorAll(hero?'#hero-options button':'.settings-tabs button:not([hidden])');
      const selected=panel.querySelector(hero?'[aria-pressed=true]':'[aria-selected=true]');
      const footer=panel.querySelector('footer'), frame=rect(panel), foot=rect(footer);
      const compact=by('hero-choice'), mobile=hero && compact.offsetWidth>0, stats=panel.querySelector('.hero-stats');
      const statsY=stats && rect(stats).top;
      const choose=b=>{if(!mobile){b.click();return;}
        compact.selectedIndex=[...choices].indexOf(b);compact.dispatchEvent(new Event('change'));};
      const fixed=()=> (!hero || (rect(stats).top===statsY && rect(body).bottom<=statsY &&
        Math.abs(rect(stats).bottom-rect(panel.querySelector('.hero-picker')).bottom)<1)) && rect(panel).top===frame.top && rect(panel).height===frame.height &&
        rect(footer).top===foot.top && rect(footer).bottom<=innerHeight && rect(panel).top>=0;
      for(const choice of choices){
        choose(choice); if(!fixed())throw Error(id+' resized');
        if(hero){
          if (by('hero-name').textContent!==choice.textContent) throw Error('selection not synchronized');
          const rates=[...by('hero-rates').children].map(row=>[row.dataset.stat,row.lastChild.textContent]);
          const id=compact.value, keys=id==='hero-veteran'?['meleeSpeed','rangedSpeed']:id==='hero-ranger'?['rangedSpeed']:
            id==='hero-beacon-warden'?['meleeSpeed']:['castSpeed'];
          if(JSON.stringify(rates.map(r=>r[0]))!==JSON.stringify(keys) || (id==='hero-veteran' && rates[1][1]!=='0.5×'))
            throw Error('wrong visible rates: '+id+' '+rates);
          if(innerHeight>=630 && body.scrollHeight>body.clientHeight+1)
            throw Error(choice.textContent+' needs scrolling at '+[innerWidth,innerHeight,body.scrollHeight,body.clientHeight]);
          const story=by('hero-story'), traits=by('hero-traits');
          if(!story.textContent.trim() || !traits.textContent.trim() || rect(story).bottom>rect(traits).top ||
             getComputedStyle(story).color!=='rgb(255, 255, 255)' || getComputedStyle(traits).color===getComputedStyle(story).color)
            throw Error(choice.textContent+' needs a white story above separate muted traits');
        }
      }
      choose(selected);
      const text=hero?by('hero-story'):body.querySelector('[role=tabpanel]:not([hidden])');
      const extra=document.createElement('p');extra.textContent='Long content. '.repeat(400);text.append(extra);
      body.scrollTop=body.scrollHeight;
      const scrolled=body.scrollTop>0 && body.scrollWidth===body.clientWidth && fixed() && rect(body).bottom<=foot.top;
      extra.remove();body.scrollTop=0;return scrolled;
    })(%r)""" % panel_id), panel_id


def check_picker_portraits(client):
    ids = client.evaluate("[...by('hero-choice').options].map(o=>o.value)")
    for i, hero_id in enumerate(ids):
        client.evaluate(f"by('hero-options').children[{i}].click()")
        wait(client, "by('hero-portrait').complete && by('hero-portrait').naturalWidth === 48")
        src = client.evaluate("by('hero-portrait').src")
        assert src.startswith('data:image/webp;base64,')
        raw = base64.b64decode(src.split(',', 1)[1])
        assert raw == (ROOT / 'src/content/portraits' / (hero_id + '.webp')).read_bytes()
        assert raw[:4] == b'RIFF' and b'ANMF' in raw
    client.evaluate("by('hero-back').click()")
    assert client.evaluate("!by('hero-portrait').hasAttribute('src')")
    client.evaluate("by('menu-start').click(); by('hero-options').children[0].click()")


def check_battle_portrait(client, reduced=False):
    client.evaluate("__cw.UI.heroSelected=__cw.G.hero; __cw.UI.draw()")
    if reduced:
        assert client.evaluate("__cw.UI.heroRect && !by('battle-portrait').hasAttribute('src')")
    else:
        wait(client, "by('battle-portrait').complete && by('battle-portrait').naturalWidth === 48")
        assert client.evaluate("""(() => {
          const {UI,R}=__cw, img=by('battle-portrait'), changes=new MutationObserver(()=>{});
          changes.observe(img,{attributes:true}); UI.draw(); UI.draw();
          const p=img.getBoundingClientRect(), r=UI.heroRect, x=(p.x+p.width/2)*R.dpr, y=(p.y+p.height/2)*R.dpr;
          return !changes.takeRecords().length && !img.hidden && getComputedStyle(img).pointerEvents==='none' &&
            x>r.x && y>r.y && x<r.x+r.w && y<r.y+r.h && !UI.ctx.getImageData(x,y,1,1).data[3];
        })()""")
        assert client.evaluate("""(() => {
          const {UI}=__cw, img=by('battle-portrait'), dialog=by('battle-settings');
          const {width,height}=img.getBoundingClientRect(), src=img.currentSrc;
          const unchanged=()=>{const r=img.getBoundingClientRect();
            return UI.heroRect && !img.hidden && img.currentSrc===src && r.width===width && r.height===height;};
          by('battle-settings-button').click(); UI.draw();
          const opened=dialog.open && unchanged();
          by('settings-return').click(); UI.draw();
          return opened && !dialog.open && unchanged();
        })()"""), 'Settings must not replace or resize the selected portrait'
        client.call('Emulation.setEmulatedMedia', features=[{'name':'prefers-reduced-motion','value':'reduce'}])
        wait(client, "!by('battle-portrait').hasAttribute('src')")
        client.call('Emulation.setEmulatedMedia', features=[])
        wait(client, "by('battle-portrait').naturalWidth === 48")
        assert client.evaluate("""(() => {
          const {UI,G,PX}=__cw, h=G.hero, def=h.def;
          try {
            PX.registerIcon('test-static-hero',def.portraitGrid);
            h.def={...def,id:'test-static-hero'}; UI.draw();
            return UI.heroRect && !by('battle-portrait').hasAttribute('src');
          } finally { h.def=def; }
        })()""")
    # Status stays visible when a tower, the ground, or nothing is selected. Capture actual canvas labels.
    assert client.evaluate("""(() => {const {UI,G,PX}=__cw,h=G.hero,p=G.party,seen=[],old=PX.text;
      UI.heroSelected=null;PX.text=(c,t,...a)=>{seen.push(t);return old(c,t,...a)};
      try {UI.draw();return !!UI.heroRect && seen.includes('Lv.'+p.level) && seen.includes('XP '+p.xp+'/'+p.nextXp) &&
        seen.includes('HP '+Math.ceil(h.hp-1e-8)+'/'+Math.ceil(h.maxHp-1e-8));}finally{PX.text=old;}
    })()""")


def check_storm_cast(client):
    # Use the deployed actor, production grid, damage pipeline and actual bolt pool. Position
    # fixtures before each tick to keep the jump distances fixed despite normal road movement.
    assert client.evaluate("""(() => {
      const {G,FX,AI,step,spawnMonster}=__cw, h=G.hero, sx=h.x, sz=h.z;
      Object.assign(G,{nextIn:1e6,spawning:false,gateSupport:null});G.queue.length=G.mons.length=0;AI.think=1e6;
      const xs=[5,7,9,11,13,5.25,17], types=['bat','skel','bat','skel','skel','bat','skel'];
      const actors=types.map(type=>spawnMonster(type,{hpMul:50,lat:0})),hp=actors.map(m=>m.hp);
      const place=()=>actors.forEach((m,i)=>Object.assign(m,{x:sx+xs[i],z:sz,y:h.y+(m.fly?3:0),vis:i!==5}));
      const must=(v,msg)=>{if(!v) throw Error(msg);}; h.atk=-1;h.cd=h.scan=0;h.target=null;
      for(let i=0;i<100;i++){place();step(1/60);
        if(i===47){const bar=G.hbars.find(b=>b.hero);must(bar && Math.abs(bar.cast-.5)<.001 && actors[0].hp===hp[0],'half-full cast bar before discharge');}
        if(actors[0].hp<hp[0])break;}
      must(G.hbars.find(b=>b.hero)?.cast===-1,'no lingering cast bar at release');
      const loss=actors.map((m,i)=>hp[i]-m.hp);
      must(JSON.stringify(loss)===JSON.stringify([36,27,20.25,15.1875,0,0,0]),'damage/cap/visibility: '+loss);
      must(h.target===actors[0]&&h.x===sx&&h.z===sz&&actors.every(m=>!m.slowT),'air/stationary/no spire slow');
      const bolts=FX.bolts.slice(-4);must(bolts.length===4,'expected four arcs');
      bolts.forEach((b,i)=>{must(Math.abs(b.b[0]-(sx+xs[i]))<1e-7,'wrong bolt destination');
        if(i)must(b.a.every((v,k)=>v===bolts[i-1].b[k]),'disconnected arc');});
      for(let i=0;i<20;i++){place();step(1/60);}
      must(actors[0].hp===hp[0]-36,'double fire');
      // Last-tick kill by another attacker: keep the visible bar and land the second cast on time.
      for(let i=20;i<95;i++){place();step(1/60);}
      must(h.castProgress>.98 && h.castTarget===actors[0],'next cast nearly finished');
      __cw.hitMonster(actors[0],1e6,'bolt',0,0,null,'magic'); xs[6]=4.5;place();step(1/60);
      must(!h.casting && h.castReleasedAt===G.t && h.target===actors[6] && actors[6].hp===hp[6]-36,'late replacement missed the release tick');
      __cw.hitAlly(h,h.hp,0,1,actors[1]);must(G.hero!==h&&G.hero.def===h.def&&G.hero.hp===265,'mage respawn');
      return true;
    })()""")


def check_veteran(client):
    # Real deployed model, sword impact, then a single ordinary arrow that deals damage on arrival.
    assert client.evaluate("""(() => {
      const {G,AI,step,spawnMonster}=__cw,h=G.hero,r=G.B.routes[0],s=r.L*.55;
      if(h.def.id!=='hero-veteran' || h.def.passive || h.def.ability) return false;
      G.nextIn=AI.think=1e6; G.gateSupport=null; G.spawning=false;
      G.queue.length=G.mons.length=G.arrows.length=0;
      const m=spawnMonster('skel',{route:r.id,s,lat:0,hpMul:20}); m.vis=true;m.spdMul=0;m.cd=1e6;
      Object.assign(h,{x:m.x,z:m.z,y:m.y,holdX:m.x,holdZ:m.z,scan:0,cd:0,atk:-1,target:null});
      const hp=m.hp;
      for(let i=0;i<40 && m.hp===hp;i++) step(1/60);
      if(h.weaponMode!=='melee' || hp-m.hp!==h.dmg || G.arrows.length) throw Error('sword impact');
      m.dead=true;
      const bat=spawnMonster('bat',{route:r.id,s,hpMul:20});
      Object.assign(bat,{vis:true,x:h.x+3,y:h.y+2,z:h.z,spdMul:0}); const life=bat.hp;
      let launched=false;
      for(let i=0;i<130 && bat.hp===life;i++) {
        step(1/60);
        if(!launched && G.arrows.some(a=>a.m===bat)) {
          if(bat.hp!==life || h.weaponMode!=='bow')throw Error('bow must release before impact');
          launched=true;
        }
      }
      return launched && life-bat.hp===h.dmg;
    })()""")


def check_storm_pursuit(client):
    # Use the playable first map and the deployed hero's normal ranged attack and damage.
    assert client.evaluate("""(() => {
      const {G,AI,step,spawnMonster,heroFloor,planHeroPath}=__cw,B=G.B,h=G.hero;
      G.mons.forEach(m=>m.dead=true);G.mons.length=0;G.nextIn=AI.think=1e6;G.gateSupport=null;
      const must=(ok,msg)=>{if(!ok)throw Error(msg);};
      const place=(x,y,z)=>Object.assign(h,{x,y,z,holdX:x,holdZ:z,scan:0,cd:0,atk:-1,target:null});
      let found;
      for(const r of B.routes) for(let i=Math.floor((r.L-12)/.3);i>25 && !found;i-=2) for(const side of [-1,1]){
        const x=r.px[i]-side*4.5*r.tz[i],z=r.pz[i]+side*4.5*r.tx[i],y=heroFloor(B,x,z,h.rad);
        // Leave room for both offset melee approaches around the caster.
        const source={x:r.px[i],y:r.py[i]+.02,z:r.pz[i],rad:.64};
        if(Number.isFinite(y) && B.dRoadAt(x,z)>3 && planHeroPath(B,source,x,z)?.length===1){found={r,i,x,y,z};break;}
      }
      must(found,'no cross-country test corridor');const {r,i,x,y,z}=found;
      place(x,y,z); h.respawnUntil=0;
      const m=spawnMonster('skel',{route:r.id,s:i*.3,lat:0,hpMul:200});m.vis=true;
      const life=G.lives,hp=h.hp;
      let road,leftRoad=false;
      for(let k=0;k<360 && h.hp===hp;k++){
        step(1/60);leftRoad||=B.dRoadAt(m.x,m.z)>1.6;
        if(m.pursuit){road??=m.s;must(m.s===road && m.route===r,'pursuit changed road progress');}
      }
      must(leftRoad && m.hp<m.maxHp && h.hp<hp && m.foe===h,'off-road spell attack never drew a melee counterattack '+JSON.stringify({x,z,leftRoad,hp:h.hp,startingHP:hp,monsterHP:m.hp,max:m.maxHp,foe:m.foe===h,road,at:[m.x,m.y,m.z],heroY:h.y,rad:m.rad,casting:h.casting?.kind}));
      const g=B.gate;place(g.x,g.y,g.z);h.holdX=h.x;h.holdZ=h.z;
      let prevX=m.x,prevZ=m.z;
      for(let k=0;k<520 && (m.pursuit || m.s<=road+.2);k++){
        step(1/60);must(Math.hypot(m.x-prevX,m.z-prevZ)<.3,'snapped back to the road');prevX=m.x;prevZ=m.z;
      }
      return m.route===r && !m.pursuit && !m.foe && m.s>road+.2 && B.dRoadAt(m.x,m.z)<1.25 && G.lives===life;
    })()""")


def check_grave_keeper(client):
    # Real menu, passive/active inputs, assembly batches, allied damage/death and stage ownership.
    client.evaluate("""const {G,UI,AI}=__cw, h=G.hero;
      if(h.def.id!=='hero-grave-keeper') throw Error('wrong hero');
      G.nextIn=AI.think=1e6; G.gateSupport=null; G.mons.length=0;
      document.activeElement.blur();""")
    assert client.evaluate("""(() => {
      // A flying pair on the gate approach, neither in melee contact. Verify the
      // deployed mage winds up, releases a visible projectile, then hits only one.
      const r=G.B.routes.find(r=>r.gate===G.B.gate),i=r.px.findIndex((x,i)=>Math.abs(Math.hypot(x-h.x,r.pz[i]-h.z)-4)<.2);
      if(i<0)throw Error('fixture outside approach');
      const pair=[-.32,.32].map(lat=>Object.assign(__cw.spawnMonster('bat',{route:r.id,hpMul:20}),
        {s:i*.3,spdMul:0,vis:true,x:r.px[i]+lat,y:h.y+1.7,z:r.pz[i],side:lat})); h.cd=h.scan=0;
      let bolt;for(let i=0;i<100 && !bolt;i++){__cw.step(1/60);bolt=G.spellBolts[0];}
      if(!bolt || !pair.includes(bolt.target) || pair.some(m=>m.hp!==m.maxHp))throw Error('missing flight/windup');
      for(let i=0;i<70 && G.spellBolts.length;i++)__cw.step(1/60);
      const ok=!G.spellBolts.length && pair.every(m=>m.maxHp-m.hp===(m===bolt.target?16:0));
      pair.forEach(m=>m.dead=true);G.mons.length=0;h.target=null;return ok;
    })()""")
    def key(k):
        for typ in ['keyDown', 'keyUp']:
            client.call('Input.dispatchKeyEvent', type=typ, key=k, code='Key'+k.upper())
    assert client.evaluate('G.retinue?.count===4 && UI.heroSelected===h && !h.def.ability'), 'default hero selection and automatic first cast'
    key('r')
    assert client.evaluate('UI.heroSelected===h && G.retinue.count===4 && h.def.passive.status().cd>0 && !UI.hud.some(b=>b.id==="hero-ability")')
    assert client.evaluate("""(() => {const passive=h.def.passive, old=passive.status;
      passive.status=()=>{throw Error('HUD queried a passive counter')};
      try {UI.draw();return !!UI.heroRect;} finally {passive.status=old;}
    })()""")
    # The same hero can still host an independent, clickable/keyed active ability.
    client.evaluate("window.manualUses=0;h.def.ability={label:'raiseRetinue',status(){return {cd:0}},activate(){manualUses++}};UI.draw()")
    key('r')
    xy=client.evaluate("(() => {const b=UI.hud.find(b=>b.id==='hero-ability'),d=__cw.R.dpr;return [(b.x+b.w/2)/d,(b.y+b.h/2)/d];})()")
    for typ,buttons in [('mousePressed',1),('mouseReleased',0)]:
        client.call('Input.dispatchMouseEvent',type=typ,x=xy[0],y=xy[1],button='left',buttons=buttons,clickCount=1)
    assert client.evaluate('delete h.def.ability;manualUses===2 && G.retinue.count===4')
    client.call('Input.dispatchKeyEvent',type='keyDown',key='Escape',code='Escape')
    client.call('Input.dispatchKeyEvent',type='keyUp',key='Escape',code='Escape')
    assert client.evaluate('!UI.heroSelected && !G.paused')  # Next automatic cast must still fire.
    assert client.evaluate("""(() => {const s=G.retinue;
      for(let i=0;i<90 && s.rising;i++)__cw.step(1/60); // Advance the first batch's assembly, not just the absolute clock.
      G.t=s.readyAt;for(let i=0;i<60 && s.count<8;i++)__cw.step(1/60);
      const ready=s.readyAt, units=s.members.slice(), newOnes=units.slice(4);
      if(s.count!==8 || s.rising!==4 || !newOnes.every(f=>!f.alive && !G.men.includes(f)))throw Error('birth isolation '+[s.count,s.rising]);
      const anchor=newOnes.map(f=>[f.x,f.y,f.z]); for(const f of newOnes)__cw.hitAlly(f,9999,0,1);
      for(let i=0;i<27;i++)__cw.step(1/60);
      if(!newOnes.every((f,j)=>f.riseLeft>0 && f.riseParts?.length>=14 && f.hp===f.maxHp &&
          f.x===anchor[j][0] && f.y===anchor[j][1] && f.z===anchor[j][2]))throw Error('forming pose/health');
      for(let i=0;i<42;i++)__cw.step(1/60);
      if(s.rising || !units.every(f=>f.isSummon && f.alive && !f.riseParts && f.hp===2*f.def.stats.maxHp && G.men.includes(f)))throw Error('incomplete assembly');
      const fallen=G.slain, gold=G.gold;
      __cw.hitAlly(units[1],9999,0,1);__cw.tick(.01,true);
      if(G.slain!==fallen || G.gold!==gold || s.count!==7 || G.men.includes(units[1]))throw Error('retirement or reward');
      __cw.hitAlly(h,9999,0,1);
      if(G.hero===h || s.count || s.rising || s.readyAt!==ready || units.some(f=>f.alive || !f.dead || !f.gone))throw Error('owner death must synchronously retire the entire squad');
      __cw.step(.01);
      if(G.men.some(f=>f.isSummon) || G.slain!==fallen || G.gold!==gold)throw Error('dead followers still active or granted rewards');
      G.t=ready;for(let i=0;i<60 && !G.retinue.count;i++)__cw.step(1/60);
      if(G.retinue.owner!==G.hero || G.retinue.count!==4 || G.retinue.members.some(f=>units.includes(f)))throw Error('respawn did not resume original cooldown');
      __cw.setPhase('fogBuild');return !G.retinue && !G.spellBolts.length && !G.men.length && !entryErrors.length;})()""")


def run(client, screenshot=None):
    url = (ROOT / 'index.html').as_uri()
    client.call('Page.enable')
    client.call('Emulation.setDeviceMetricsOverride', width=1200, height=680, deviceScaleFactor=1, mobile=False)
    client.call('Page.addScriptToEvaluateOnNewDocument', source="""
      const by = id => document.getElementById(id);
      window.entryWarnings = []; const warn = console.warn; console.warn = (...args) => { entryWarnings.push(args.map(String).join(" ")); warn(...args); };
      window.entryErrors = []; window.webglCalls = [];
      addEventListener('error', e => entryErrors.push(e.message));
      window.startedAudio = [];
      const Audio = window.AudioContext;
      window.AudioContext = class extends Audio {
        constructor(...args) {
          super(...args);
          startedAudio.push(this);
        }
        createDynamicsCompressor() {
          const comp = super.createDynamicsCompressor();
          this.meter = this.createAnalyser(); comp.connect(this.meter);
          this.samples = new Float32Array(this.meter.fftSize);
          return comp;
        }
        peak() {
          if (!this.meter) return 0;
          this.meter.getFloatTimeDomainData(this.samples);
          return Math.max(...this.samples.map(Math.abs));
        }
      };
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        if (type.startsWith('webgl')) webglCalls.push(this.id || 'overlay');
        return getContext.call(this, type, ...args);
      };
      // Track the animation clock actually sent to the battlefield GPU during the reveal.
      const shaderTimes = new WeakSet();
      window.revealTimes = new Set(); window.menuTimes = new Set(); window.closingTimes = new Set();
      const gl = WebGL2RenderingContext.prototype;
      const getUniformLocation = gl.getUniformLocation;
      gl.getUniformLocation = function(program, name) {
        const location = getUniformLocation.call(this, program, name);
        if (location && this.canvas.id === 'gl' && name === 'uTime') shaderTimes.add(location);
        return location;
      };
      const uniform1f = gl.uniform1f;
      gl.uniform1f = function(location, value) {
        if (shaderTimes.has(location) && !by('main-menu').hidden) {
          menuTimes.add(value);
          if (!by('entry-fog').hidden) closingTimes.add(value);
        } else if (shaderTimes.has(location) && !by('entry-fog').hidden && by('load').hidden) revealTimes.add(value);
        uniform1f.call(this, location, value);
      };
      addEventListener('cw-ready', () => {
        const {G} = __cw;
        window.entryStart = {time:G.t, wave:G.k, countdown:G.nextIn};
      });
      const consoleError = console.error;
      console.error = (...args) => { entryErrors.push(args.map(String).join(' ')); consoleError(...args); };
    """)
    client.call('Page.navigate', url=url + '#lang=zh')
    wait(client, "by('menu-start')?.textContent && !by('main-menu').hidden")
    assert client.evaluate("!window.__cw && document.querySelector('.menu-beta').textContent === 'BETA'")
    wait(client, "by('main-menu').hasAttribute('data-live') && menuTimes.size >= 3")
    wait(client, "Number(getComputedStyle(by('main-menu'), '::before').opacity) === 0")
    if screenshot:
        screenshot.write_bytes(base64.b64decode(client.call('Page.captureScreenshot', format='png')['data']))
    client.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new Event('visibilitychange')); window.pausedTimes = menuTimes.size")
    time.sleep(.3)
    assert client.evaluate("menuTimes.size === pausedTimes && !window.__cw")
    client.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    wait(client, 'menuTimes.size > pausedTimes')
    # A trusted click on the title itself must start sound without navigating or loading a battle.
    assert client.evaluate('startedAudio.length === 1')
    x, y = client.evaluate("(() => {const r=by('game-title').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    for event in ('mousePressed', 'mouseReleased'):
        client.call('Input.dispatchMouseEvent', type=event, x=x, y=y, button='left', clickCount=1)
    wait(client, "startedAudio[0].state === 'running' && startedAudio[0].peak() > .001 && !by('menu-title').hidden && !window.__cw")
    client.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new Event('visibilitychange'))")
    wait(client, "startedAudio[0].state === 'suspended'")
    client.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    wait(client, "startedAudio[0].state === 'running' && startedAudio[0].peak() > .001")
    client.evaluate("window.titleAudioTime = startedAudio[0].currentTime; by('menu-quit').click()")
    assert client.evaluate("!by('menu-exit').hidden && by('menu-title').hidden")
    client.evaluate("by('menu-exit-back').click(); by('menu-settings').click()")
    assert client.evaluate("by('battle-settings').open && by('settings-tab-battle').hidden && by('settings-tab-tests').hidden && !window.__cw")
    check_menu_layout(client, 'battle-settings')
    assert client.evaluate("""(() => {
      by('settings-tab-prefs').dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', bubbles:true}));
      return document.activeElement.id === 'settings-tab-controls';
    })()""")
    client.evaluate("""const pan = by('settings-pan'); pan.value = '135';
      pan.dispatchEvent(new Event('input')); pan.dispatchEvent(new Event('change'));
      by('settings-return').click(); by('menu-start').click();""")
    assert client.evaluate("""!by('menu-heroes').hidden && by('hero-name').textContent.length > 5 &&
      by('hero-health').textContent === '420' &&
      by('hero-options').querySelector('button').getAttribute('aria-pressed') === 'true'""")
    check_menu_layout(client, 'menu-heroes')
    check_picker_portraits(client)
    wait(client, "by('hero-portrait').complete && by('hero-portrait').naturalWidth === 48")
    client.evaluate("""window.entryStates = [];
      const img=by('hero-portrait'), deploySrc=img.currentSrc;
      new MutationObserver(() => entryStates.push({menu:!by('main-menu').hidden,
        portrait:!img.hidden && img.currentSrc===deploySrc,
        loading:!by('load').hidden, progress:by('load-progress').value,
        fog:!by('entry-fog').hidden, renderer:webglCalls.includes('gl')}))
        .observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden', 'value']});""")
    assert client.evaluate("startedAudio.length === 1 && startedAudio[0].currentTime >= titleAudioTime")
    x, y = client.evaluate("(() => {const r=by('hero-deploy').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    for event in ('mousePressed', 'mouseReleased'):
        client.call('Input.dispatchMouseEvent', type=event, x=x, y=y, button='left', clickCount=1)
    client.evaluate("by('hero-deploy').click()")  # Double activation must not create a second context or battle.
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("startedAudio.length === 1 && startedAudio[0].state === 'running' && startedAudio[0].currentTime > titleAudioTime")
    assert client.evaluate("""entryStates.some(s => s.menu && s.fog && s.renderer) &&
      entryStates.every(s => !s.menu || !s.fog || s.portrait) &&
      entryStates.some(s => !s.menu && s.loading && s.progress === 4 && s.fog && s.renderer) &&
      webglCalls.filter(id => id === 'gl').length === 1 && !by('entry-fog').querySelector('canvas')""")
    assert client.evaluate("!by('hero-portrait').hasAttribute('src')")
    assert client.evaluate("closingTimes.size >= 1 && !by('main-menu').hasAttribute('data-live') && __cw.G.B.custom.id === 'stonebound_forest' && __cw.G.slain === 0")
    assert client.evaluate('revealTimes.size >= 2'), client.evaluate('[...revealTimes]')
    assert client.evaluate('entryStart.time > 0 && entryStart.wave === 0 && entryStart.countdown === .9')
    assert client.evaluate("__cw.G.hero?.def.id === 'hero-beacon-warden' && __cw.G.hero.def.id === __cw.G.heroId")
    assert client.evaluate("__cw.LT.beacon.visible && __cw.LT.towers.every(l => l.visible) && __cw.FX.decals.mesh.visible && __cw.CAM.zoom < 1.5")
    client.evaluate("__cw.G.paused = true; by('battle-settings-button').click()")
    assert client.evaluate("""by('battle-settings').open && !by('settings-tab-battle').hidden &&
      !by('settings-tab-tests').hidden && by('settings-pan').value === '135'""")
    check_menu_layout(client, 'battle-settings')
    assert client.evaluate("by('settings-return').click(); __cw.G.paused")
    errors = client.evaluate('entryErrors')
    assert not errors, errors

    client.call('Page.navigate', url='about:blank')
    client.call('Page.navigate', url=url + '#manual=1&map=random&seed=4')
    wait(client, 'Boolean(window.__cw)')
    assert client.evaluate("by('main-menu').hidden && webglCalls.length === 1 && __cw.G.t === 0 && startedAudio.length === 0")
    assert client.evaluate("__cw.tick(.033, true); __cw.G.t === .033 && !entryErrors.length")
    check_focus_mask(client)
    check_battle_portrait(client)

    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setDeviceMetricsOverride', width=375, height=640, deviceScaleFactor=2, mobile=True)
    client.call('Emulation.setEmulatedMedia', features=[{'name':'prefers-reduced-motion', 'value':'reduce'}])
    client.call('Page.navigate', url=url + '#lang=en')
    wait(client, "by('menu-start')?.textContent === 'Start Game' && !by('main-menu').hidden")
    assert client.evaluate("!webglCalls.length && !by('main-menu').hasAttribute('data-live')")
    client.evaluate("by('menu-settings').click()")
    check_menu_layout(client, 'battle-settings')
    client.evaluate("by('settings-return').click();by('menu-start').click()")
    check_menu_layout(client, 'menu-heroes')
    client.call('Emulation.setDeviceMetricsOverride', width=640, height=360, deviceScaleFactor=2, mobile=True)
    check_menu_layout(client, 'menu-heroes')
    client.evaluate("by('hero-back').click();by('menu-settings').click()")
    check_menu_layout(client, 'battle-settings')
    client.evaluate("by('settings-return').click();by('menu-start').click()")
    client.call('Emulation.setDeviceMetricsOverride', width=375, height=640, deviceScaleFactor=2, mobile=True)
    assert client.evaluate("""by('hero-name').textContent.startsWith('Rowan') &&
      by('main-menu').scrollWidth === by('main-menu').clientWidth &&
      by('hero-deploy').getBoundingClientRect().width > 44""")
    assert client.evaluate("[...by('hero-options').children].slice(0,5).map(b=>b.textContent).join(',').match(/^Rowan[^,]*,Ise[^,]*,Vael[^,]*,The Veteran,Linn · Ranger$/)!==null")
    client.evaluate("[...by('hero-options').children].find(b => b.textContent.includes('Stormcaller')).click()")
    wait(client, "by('hero-role').textContent.includes('Chain lightning') && by('hero-health').textContent === '265' && by('hero-portrait').naturalWidth > 0 && by('hero-portrait').src.startsWith('data:image/png;')")
    client.evaluate("by('hero-deploy').click()")
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("webglCalls.length === 1 && webglCalls[0] === 'gl' && !entryErrors.length")

    assert client.evaluate("__cw.G.hero.def.id==='hero-storm-caller' && __cw.G.heroId===__cw.G.hero.def.id")
    check_storm_cast(client)
    check_storm_pursuit(client)

    # Deploy while the generator is still pending: do not finish or briefly show that scene.
    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setEmulatedMedia', features=[])
    client.call('Page.addScriptToEvaluateOnNewDocument', source="""
      if (location.hash.includes('quick')) requestAnimationFrame(function quick() {
        if (!webglCalls.includes('gl')) { requestAnimationFrame(quick); return; }
        window.blackBeforeDeploy = getComputedStyle(by('main-menu'), '::before').backgroundColor === 'rgb(0, 0, 0)' &&
          getComputedStyle(by('main-menu'), '::before').opacity === '1';
        by('menu-start').click(); [...by('hero-options').children].find(b=>b.textContent === 'Vael · The Dead One').click(); by('hero-deploy').click();
      });
    """)
    client.call('Page.navigate', url=url + '#quick=1&lang=en')
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("webglCalls.filter(id => id === 'gl').length === 1 && blackBeforeDeploy && !menuTimes.size && !entryErrors.length")
    check_grave_keeper(client)

    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setEmulatedMedia', features=[{'name':'prefers-reduced-motion','value':'reduce'}])
    client.call('Page.navigate', url=url + '#lang=en')
    wait(client, "by('menu-start')?.textContent === 'Start Game' && !by('main-menu').hidden")
    client.evaluate("by('menu-start').click(); [...by('hero-options').children].find(b=>b.textContent==='The Veteran').click(); by('hero-deploy').click()")
    wait(client, "window.__cw && by('entry-fog').hidden")
    check_battle_portrait(client, reduced=True)
    check_veteran(client)
    assert client.evaluate('!entryErrors.length'), client.evaluate('entryErrors')

    client.call('Page.navigate', url='about:blank')
    client.call('Page.navigate', url=url + '#lang=en')
    wait(client, "by('menu-start')?.textContent === 'Start Game' && !by('main-menu').hidden")
    client.evaluate("by('menu-start').click(); [...by('hero-options').children].find(b=>b.textContent==='Linn · Ranger').click(); by('hero-deploy').click()")
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("""(() => {
      const {G,AI,spawnMonster,step}=__cw,h=G.hero;
      if(h.def.id!=='hero-ranger' || h.dmg!==20) return false;
      G.nextIn=AI.think=1e6; G.gateSupport=null;G.queue.length=G.mons.length=G.arrows.length=0;
      const m=spawnMonster('bat',{hpMul:200});m.spdMul=0;m.vis=true;
      const health=m.hp, seen=new Set(), tally=[0,0];
      for(let i=0;i<550 && (h.volleyClock||0)<8.05;i++) {
        Object.assign(m,{x:h.x+3,y:h.y+2,z:h.z});step(1/60);
        for(const a of G.arrows) if(a.m===m && !seen.has(a)) {
          if((h.volleyActive && !a.ammo.flame) || a.lI!==0 || a.dmg!==20) throw Error('wrong arrow at release');
          seen.add(a);tally[+h.volleyActive]++;
        }
      }
      return tally[0]>=7 && tally[0]<=9 && tally[1]>=14 && tally[1]<=15 && m.hp<health && h.bow && !h.volleyActive;
    })()""")
    assert client.evaluate('!entryErrors.length'), client.evaluate('entryErrors')


    client.call('Page.navigate', url=(ROOT / 'tools/benchmark/play.html').as_uri() + '#map=stonebound_forest')
    wait(client, "window.__cw && !by('bench-panel').hidden")
    assert client.evaluate("__cw.G.t === 1/60 && !revealTimes.size && !entryErrors.length"), client.evaluate('[__cw.G.t, entryErrors]')  # One preview frame.


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--screenshot', type=Path, help='capture the live desktop title screen')
    args = parser.parse_args()
    with browser_profile() as profile, chromium_page(profile) as client:
        run(client, args.screenshot)
    print('Title flow, settings, fog handoff, direct startup, GPU focus mask and off-road combat passed')
