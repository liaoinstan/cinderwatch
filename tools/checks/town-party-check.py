"""Drive the packaged game's town and roster through their actual HUD and combat."""
import base64
import json
import sys
from pathlib import Path

import time

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'benchmark'))
from run import browser_profile, chromium_page


def check(c, screenshots=None):
    js = c.evaluate
    c.call('Emulation.setDeviceMetricsOverride', width=1280, height=720, deviceScaleFactor=1, mobile=False)
    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', source="""
      window.entryErrors=[]; window.entryWarnings=[];
      addEventListener('error',e=>entryErrors.push(e.message));
      addEventListener('unhandledrejection',e=>entryErrors.push(String(e.reason)));
    """)
    c.call('Page.navigate', url=(ROOT / 'index.html').as_uri()+'#manual=1&lang=en')
    for _ in range(600):
        if js('Boolean(window.__cw)'): break
        issue=js('window.CWDiag?.lastSaved?.fatalError')
        if issue: raise AssertionError(issue)
        time.sleep(.1)
    else: raise AssertionError(js("[entryErrors,document.querySelector('#load').innerText]"))
    initial = js("""(() => {
      const {G,AI}=__cw,p=G.party,b=G.B;
      G.gateSupport=null;G.nextIn=AI.think=1e6;G.mons.length=0;
      window.game=G;window.captain=G.hero;
      window.ticks=(n,dt=1/30)=>{for(let i=0;i<n;i++)__cw.tick(dt,false)};
      window.view=(x,z,zoom=1.5)=>{__cw.lock=[x,z,zoom];__cw.tick(0,true)};
      window.point=(x,y,z)=>{const p=__cw.UI.proj(x,y,z);return [p.x/__cw.R.dpr,p.y/__cw.R.dpr]};
      const post=(id)=>p.posts.find(n=>n.id===id);window.post=post;
      return {hero:captain.def.id,npcs:p.posts.length,routes:b.routes.map(r=>r.gate.id),
        paths:p.posts.map(n=>[n.id,Boolean(__cw.planHeroPath(b,{x:9.5,z:-33.2,rad:captain.rad,
          y:__cw.heroFloor(b,9.5,-33.2,captain.rad)},n.x,n.z))]), bridges:b.bridges.length};
    })()""")
    print('Town routes and accessible posts', initial, flush=True)
    assert initial['routes'].count('east')==initial['routes'].count('main')==2
    assert initial['npcs']==13 and all(path for _, path in initial['paths']), initial

    # Every lane must leave a pedestrian corridor, not just a path around the district.
    obstructed = js("""game.B.district.lanes.flatMap(l=>l.pts.slice(1).flatMap(([bx,bz],i)=>{
      const [ax,az]=l.pts[i],steps=Math.ceil(Math.hypot(bx-ax,bz-az)/.3), blocked=[];
      for(let j=0;j<=steps;j++){const x=ax+(bx-ax)*j/steps,z=az+(bz-az)*j/steps;
        if(!Number.isFinite(__cw.heroFloor(game.B,x,z,captain.rad)))blocked.push([x,z]);}
      return blocked;}))""")
    assert not obstructed, obstructed

    def click(xy, button='left'):
        for event in ('mousePressed','mouseReleased'):
            c.call('Input.dispatchMouseEvent', type=event, x=xy[0], y=xy[1], button=button, clickCount=1)

    def hover(xy, expected, cursor='pointer'):
        fallback = 'crosshair' if cursor=='attack' else cursor
        c.call('Input.dispatchMouseEvent', type='mouseMoved', x=xy[0], y=xy[1])
        assert js(f'''(()=>{{const {{UI,R}}=__cw; UI.updateHover();
          const css=getComputedStyle(R.canvas).cursor;
          return UI.hoverActor==={expected} && UI.cursor==='{cursor}' && css.includes('data:image/png') &&
            css.endsWith('{fallback}');
        }})()'''), (xy,expected,js('[__cw.UI.cursor,__cw.UI.hoverActor?.id,entryErrors]'))

    def key(value, code):
        for event in ('keyDown','keyUp'):
            c.call('Input.dispatchKeyEvent', type=event, key=value, code=code)

    def photo(name):
        if screenshots:
            image = c.call('Page.captureScreenshot', format='png')['data']
            (screenshots / (name+'.png')).write_bytes(base64.b64decode(image))

    def click_post(id):
        target=js('''(id=>{const n=post(id);return Math.hypot(n.x-captain.x,n.z-captain.z)>5?[n.x,n.z]:null})('''+json.dumps(id)+')')
        if target: order(*target)
        xy=js("""(id=>{const n=post(id);view(n.x,n.z,1.8);return [n.sx/__cw.R.dpr,n.sy/__cw.R.dpr]})("""+json.dumps(id)+')')
        click(xy)
        start=js("""(()=>({pending:game.party.pending?.npc.id, order:captain.order?.path,deny:__cw.UI.heroDeny,
          selected:__cw.UI.heroSelected?.def.id, toGate:!!__cw.planHeroPath(game.B,captain,9.5,-27.4)}))()""")
        status=js("""(()=>{for(let i=0;i<1250&&!document.querySelector('#party-panel').open;i++) {
            ticks(1); if(!game.party.pending) break;
          } return {dialog:document.querySelector('#party-panel').open,at:[captain.x,captain.z], errors:entryErrors}})()""")
        assert status['dialog'] and not status['errors'], (id,xy,start,status)

    def order(x,z):
        xy=js(f"""(()=>{{view({x},{z});__cw.UI.heroSelected=captain;
          return point({x},__cw.heroFloor(game.B,{x},{z},captain.rad),{z})}})()""")
        click(xy,'right')
        status=js(f"""(()=>{{for(let i=0;i<1050&&captain.order;i++)ticks(1);
          return {{error:Math.hypot(captain.x-({x}),captain.z-({z})),at:[captain.x,captain.z], errors:entryErrors}}}})()""")
        assert status['error']<.15 and not status['errors'], ((x,z),status)

    def control(selector):
        xy=js("""(sel=>{const e=document.querySelector(sel);if(!e || e.disabled)throw Error(sel);
          const r=e.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]})("""+json.dumps(selector)+')')
        click(xy)

    # A remote speech marker must not issue an order. A ground click should traverse the gate.
    xy=js('''(()=>{const n=post('hero-grave-keeper');view(n.x,n.z,1.8);return [n.sx/__cw.R.dpr,n.sy/__cw.R.dpr]})()''')
    hover(xy, '''post('hero-grave-keeper')''')
    click(xy)
    assert js('!game.party.pending && !captain.order')
    failed=js('game.party.posts.filter(n=>!__cw.planHeroPath(game.B,captain,n.x,n.z)).map(n=>n.id)')
    assert not failed,failed
    order(8.8,-40)
    # Use the actual click ray and timed walk in both directions, including the
    # reported detour. Small changes in the moving start must not require a retry.
    lengths=js("""(()=>{const {planHeroPath,heroFloor}=__cw,b=game.B,rad=captain.rad;
      return [[8,-3],[8.07,-3],[7.95,-3],[-9,-5],[-8.93,-5],[-6,-21],[-5.93,-21],
              [-15,3],[-14.93,3],[-18,7],[-17.93,7]].map(([x,z])=>{
        const start={x,z,rad,y:heroFloor(b,x,z,rad)},path=planHeroPath(b,start,-2.8,-45);
        if(!path || path.at(-1).x!==-2.8 || path.at(-1).z!==-45)return null;
        let a=start,len=0;
        for(const p of path){len+=Math.hypot(p.x-a.x,p.z-a.z);a=p;}
        return len;
      });})()""")
    assert all(lengths) and max(lengths[:3])<51, lengths
    print('Long orders to (-2.8,-45):',lengths,flush=True)
    order(8,-3)
    order(-2.8,-45)
    order(8.8,-40)
    # Approach from within the market and recruit a caster and two shields.
    click_post('hero-grave-keeper')
    assert js("captain.z < -30 && game.party.roster.length===1")
    control('#party-recruit')
    assert js("game.party.roster[1].def.id==='hero-grave-keeper' && !post('hero-grave-keeper')")
    assert js("""(()=>{const p=game.party, old=p.xp, m=__cw.spawnMonster('skel',{level:2});
      __cw.hitMonster(m,9999,'sword',0,0,null);return m.dead && p.xp===old})()""")
    click_post('shield-1')
    control('#party-recruit')
    click_post('shield-2')
    control('#party-recruit')
    click_post('hero-storm-caller')
    control('#party-decline')
    assert js("!!post('hero-storm-caller') && game.party.roster.length===4 && game.hero===captain")
    js('view(-3,-43,1.46)')
    photo('town')

    key('i','KeyI')
    assert js("""document.querySelector('#party-panel').open && game.paused &&
      document.querySelectorAll('button[data-worn=false]').length===5""")
    photo('pack')
    assert js("""(()=>{const h=captain,opts={def:{}};h.hitAt=game.t;
      let hp=h.hp; __cw.hitAlly(h,10,0,0,opts);window.before=hp-h.hp; return before>0})()""")
    control('[data-item=mail][data-worn=false]')
    assert js("""(()=>{const r=game.party.roster,h=captain;let hp=h.hp;__cw.hitAlly(h,10,0,0,{def:{}});
      window.armored=hp-h.hp;return armored<before && r[0].equipment.armor.wearer===r[0] &&
        !r[1].equipment.armor && !r[2].equipment.armor && !r[3].equipment.armor})()""")
    print('Same 10-point physical hit', js('[before,armored]'),flush=True)
    control('[data-item=mail][data-worn=true]')
    js("""(()=>{const s=document.querySelector('#party-member');s.value=game.party.roster[1].id;s.dispatchEvent(new Event('change'))})()""")
    assert js("document.querySelector('[data-item=mail]').disabled")
    control('[data-item=mantle][data-worn=false]')
    js("""(()=>{const s=document.querySelector('#party-member');s.value='shield-1';s.dispatchEvent(new Event('change'))})()""")
    control('[data-item=mail][data-worn=false]')
    key('i','KeyI')
    assert js("""!document.querySelector('#party-panel').open && !game.paused &&
      game.party.roster[2].equipment.armor?.kind==='mail' && !game.party.roster[3].equipment.armor &&
      game.party.items.filter(i=>i.kind==='mail').length===1""")

    order(9.5,-37)
    order(9.5,-33.22)
    order(9.5,-25.2)
    walk=js("""(()=>{ticks(110);return game.party.roster.slice(1).map(r=>[r.id,r.actor.x,r.actor.z,
      Math.hypot(r.actor.x-captain.x,r.actor.z-captain.z)])})()""")
    print('Outside the east gate',walk,flush=True)
    assert all(row[-1]<5 for row in walk),walk
    assert js("""(()=>{view(captain.x,captain.z);ticks(1);const f=game.party.roster[1].actor;
      f.hp=f.maxHp;captain.hp=captain.maxHp;ticks(1);
      const bars=()=>game.hbars.filter(b=>b.member&&b.man&&b.x===f.x&&b.z===f.z&&!b.hero).length;
      if(!game.hbars.some(b=>b.hero&&b.x===captain.x&&b.z===captain.z)||bars())return false;
      __cw.hitAlly(f,10,0,0,{def:{}});ticks(1);return bars()===1})()""")
    xy=js('''(()=>{const f=game.party.roster[1].actor;view(f.x,f.z,2.5);
      return point(f.x,f.y+.775*f.scale,f.z)})()''')
    hover(xy, 'game.party.roster[1].actor')
    click(xy)
    assert js('''(()=>{const {UI}=__cw; ticks(1,0); return UI.inspected===game.party.roster[1].actor &&
      UI.inspectRect && UI.inspectRing.visible && !UI.heroSelected && !UI.heroRing.visible})()''')
    key('Escape','Escape')
    assert js('ticks(1,0); !__cw.UI.inspected && !__cw.UI.inspectRing.visible && !!__cw.UI.heroRect')
    js('view(captain.x,captain.z)')
    # Use real casualties, first-clear award, actor sheets and level-up sprite submission.
    assert js("""(()=>{const p=game.party, {DIRECTOR,FX,spawnMonster,hitMonster}=__cw;
      if(p.level!==1) return false;
      const xp=p.xp, points=p.talentPoints, members=p.roster.map(r=>r.actor);
      for(const f of members)f.hp=1;
      const m=spawnMonster('skel',{level:2});hitMonster(m,9999,'sword',0,0,null);
      if(p.xp!==xp+20 || !m.dead) return false;
      const before=FX.attached.length;
      if(!DIRECTOR.awardObjectiveXp('test:mission',p.nextXp-p.xp+7) || DIRECTOR.awardObjectiveXp('test:mission',50))return false;
      return p.level===2 && p.xp===7 && p.talentPoints===points+1 && FX.attached.length>before && members.every(f=>FX.attached.some(e=>e.owner===f)) &&
        members.every(f=>f.level===2 && f.hp===f.maxHp) && game.stage.progression.monsterLevel===1 &&
        spawnMonster('skel',{rewardXp:false}).killXp===0;
    })()""")
    # Move during the ~1s effect and read the GPU-bound batch data, not just its owner ID.
    xy=js("""(()=>{__cw.UI.heroSelected=captain;return point(9.5,__cw.heroFloor(game.B,9.5,-24.4,captain.rad),-24.4)})()""")
    click(xy,'right')
    assert js('!!captain.order'), js('[captain.z,__cw.UI.heroDeny,entryErrors]')
    assert js("""(()=>{const z0=captain.z,{segs,add}=__cw.FX;
      for(let k=0;k<4;k++) {ticks(1);const at=(a,i)=>Math.abs(a[i]-captain.x)<1e-4 &&
        Math.abs(a[i+1]-captain.y-.08)<1e-4 && Math.abs(a[i+2]-captain.z)<1e-4;
        let column=false,ring=false;
        for(let i=0;i<add.n;i++)if(at(add.aPos.array,3*i)) {
          column ||= add.aMisc.array[4*i]===8;
          ring ||= add.aMisc.array[4*i]===4;
        }
        if(!column || !ring)return false;
      }return Math.abs(captain.z-z0)>.05})()""")
    order(9.5,-25.2)
    combat=js("""(()=>{const G=game, f=G.party.roster[1].actor,b=G.B, r=b.routes.find(t=>t.gate.id==='east');
      const m=__cw.spawnMonster('knight',{route:r.id,s:r.L-4,hpMul:45});
      m.vis=true;m.spdMul=0; const hp=m.hp; let cast=false, summons=false, membersRespond=false;
      for(let i=0;i<330;i++){ticks(1);cast ||= G.spellBolts.some(a=>a.m===m) || !!f.castReleasedAt;
        summons ||= f.ownedRetinue?.members.some(v=>v?.alive);
        membersRespond ||= G.party.formation.members.filter(v=>v?.target===m).length>1;}
      return {cast,summons,membersRespond,damage:hp-m.hp};})()""")
    print('Outside combat',combat,flush=True)
    assert combat['cast'] and combat['summons'] and combat['membersRespond'] and combat['damage']>0,combat
    order(9.5,-33.22)
    order(8.8,-40)
    # Give the rear rank time to file through the narrow original arch.
    js('ticks(110)')
    assert js("""game.party.formation.members.filter(Boolean).every(f=>
      !f.target && Math.hypot(f.x-captain.x,f.z-captain.z)<5.5)""")

    js("""(()=>{const f=game.party.roster[2].actor;f.respawnUntil=0;__cw.hitAlly(f,1e5,0,0,{def:{}});
      game.mons.length=game.spellBolts.length=0;})()""")
    assert js("game.party.roster[2].down && game.party.roster[2].equipment.armor.kind==='mail'")
    click_post('infirmary')
    control('#party-revive')
    assert js("""!game.party.roster[2].down && game.party.roster[2].actor.alive &&
      game.party.roster[2].actor.stats.physicalResist>=.32 && entryErrors.length===0""")

    click_post('hero-ranger')
    control('#party-recruit')
    click_post('bow-1')
    control('#party-recruit')
    click_post('bow-2')
    control('#party-recruit')
    click_post('hero-storm-caller')
    assert js("document.querySelector('#party-recruit').disabled")
    control('#party-decline')
    assert js("""ticks(240); !game.party.roster.find(r=>r.def.id==='hero-ranger').actor.volleyClock &&
      game.party.roster.filter(r=>r.def.attack==='bow').length===2 && game.hero===captain && !entryErrors.length""")
    assert js("""(()=>{const p=game.party,gear=p.roster[2].equipment.armor,count=p.items.length;
      __cw.hitAlly(captain,1e5,0,0,{def:{}});
      if(game.hero===captain || p.roster[0].actor!==game.hero || p.formation.owner!==game.hero) return false;
      __cw.setPhase('clear');
      for(let i=0;i<1800 && game.phase!=='play';i++)__cw.step(1/30);
      return game.B.custom.id==='crescent_oasis' && game.party===p && p.roster.length===7 &&
        p.items.length===count && gear.wearer===p.roster[2] && p.roster[2].equipment.armor===gear &&
        p.roster.every(r=>r.actor?.alive) && !p.posts.length && !entryErrors.length})()""")
    print('Recruitment, slot limit, melee and spell combat, withdrawal, gear ownership, health bars and revival passed')

    # The new stage starts with the captain selected. Check attack and inspection separately.
    xy=js('''(()=>{const {G,AI,spawnMonster}=__cw;
      G.nextIn=AI.think=1e6;G.gateSupport=null;
      const m=window.subject=spawnMonster('skel',{s:G.B.routes[0].L*.5,level:3,lat:0});
      m.vis=true;m.spdMul=0;m.flash=.35;view(m.x,m.z,2);ticks(1,0);
      return point(m.x,m.y+.7,m.z)})()''')
    # A frozen frame must brighten just the hovered model and restore its previous
    # instance attributes on exit, without affecting damage flash or selection.
    c.call('Input.dispatchMouseEvent', type='mouseMoved', x=30, y=25)
    js('''__cw.UI.updateHover();window.flashes=()=>{let sum=0;
      for(const obj of __cw.R.scene.children){const a=obj.geometry?.attributes.aFlash?.array;
        if(a)for(let i=0;i<obj.count;i++)sum+=a[i];}return sum};
      window.baseLight=flashes();window.hitFlash=subject.flash;''')
    hover(xy, 'subject', 'attack')
    assert js('window.lit=flashes(); lit>baseLight && subject.flash===hitFlash && hitFlash>0 && !__cw.UI.inspected')
    # Live submissions and frozen hover must agree, even over a nonzero hit flash.
    assert js('''ticks(2,0); __cw.UI.updateHover(); flashes()===lit &&
      __cw.UI.hoverActor===subject && subject.flash===hitFlash''')
    c.call('Input.dispatchMouseEvent', type='mouseMoved', x=30, y=25)
    assert js('''__cw.UI.updateHover(); flashes()===baseLight && !__cw.UI.hoverActor &&
      getComputedStyle(__cw.R.canvas).cursor.endsWith('default')''')
    assert js('ticks(1,0); flashes()===baseLight && subject.flash===hitFlash')
    # Starting a camera pan on an enemy must not issue either kind of order.
    for event,delta in [('mousePressed',0),('mouseMoved',20),('mouseReleased',20)]:
        c.call('Input.dispatchMouseEvent',type=event,x=xy[0]+delta,y=xy[1],button='right',
               buttons=0 if event=='mouseReleased' else 2,clickCount=1)
    assert js('!game.hero.attackOrder && !game.hero.order && __cw.UI.heroSelected===game.hero')
    xy=js('view(subject.x,subject.z,2);point(subject.x,subject.y+.7,subject.z)')
    # Moving between press and release must not make us lose the clicked enemy.
    c.call('Input.dispatchMouseEvent',type='mousePressed',x=xy[0],y=xy[1],button='right',buttons=2,clickCount=1)
    js('subject.x+=3')
    c.call('Input.dispatchMouseEvent',type='mouseReleased',x=xy[0],y=xy[1],button='right',buttons=0,clickCount=1)
    assert js('''(()=>{subject.x-=3;const {UI,G}=__cw,h=G.hero,x=h.x,z=h.z;ticks(3);
      return h.attackOrder?.target===subject && (x!==h.x || z!==h.z) && UI.heroSelected===h &&
        UI.heroRing.visible && UI.heroMark?.attack===h.attackOrder && !UI.inspectRing.visible &&
        !UI.inspected && !UI.inspectRect})()'''), js('entryErrors')
    here=js('''(()=>{const h=game.hero;view(h.x,h.z,2);return point(h.x,h.y,h.z)})()''')
    click(here,'right')
    assert js('ticks(4); !game.hero.attackOrder && !game.hero.order && __cw.UI.heroSelected===game.hero')
    xy=js('view(subject.x,subject.z,2);point(subject.x,subject.y+.7,subject.z)')
    hover(xy, 'subject', 'attack')
    click(xy)
    hover(xy, 'subject')
    assert js('!game.hero.attackOrder && !game.hero.order')
    assert js('''(()=>{const {UI,PX}=__cw, seen=[],old=PX.text;
      PX.text=(c,t,...a)=>{seen.push(t);return old(c,t,...a)};
      try {ticks(1,0);return UI.inspected===subject && UI.inspectRect && !UI.heroSelected && UI.inspectRing.visible &&
        !UI.heroRing.visible && !UI.heroRing.material.color.equals(UI.inspectRing.material.color) &&
        seen.includes('Lv.3') && seen.includes('Skeleton') && seen.some(s=>String(s).startsWith('HP '));}
      finally {PX.text=old;}})()'''), js('entryErrors')
    click([670,390],'right')
    assert js('!game.hero.order && __cw.UI.inspected===subject')
    key('h','KeyH')
    js('view(subject.x,subject.z,2)')
    for event,delta in [('mousePressed',0),('mouseMoved',20),('mouseReleased',20)]:
        c.call('Input.dispatchMouseEvent',type=event,x=xy[0]+delta,y=xy[1]+delta,
               button='left',buttons=0 if event=='mouseReleased' else 1,clickCount=1)
        if event=='mouseMoved':
            assert js('''ticks(1,0); !__cw.UI.hoverActor && getComputedStyle(__cw.R.canvas).cursor.endsWith('crosshair')''')
    assert js('ticks(1,0); !game.hero.attackOrder && !__cw.UI.inspected && !__cw.UI.heroSelected && !__cw.UI.menu')
    click(xy)
    assert js('''__cw.UI.inspected===subject && (()=>{__cw.hitMonster(subject,1e6,'sword',0,0,null);
      ticks(1,0);return !__cw.UI.inspected && !__cw.UI.inspectRing.visible})()''')
    # A lethal hit during pursuit converts the attack to a silent walk.
    key('h','KeyH')
    xy=js('''(()=>{const m=window.victim=__cw.spawnMonster('skel',{s:game.B.routes[0].L*.5,lat:0});
      m.vis=true;m.spdMul=0;view(m.x,m.z,2);return point(m.x,m.y+.7,m.z)})()''')
    click(xy,'right')
    assert js('''(()=>{const {UI,G}=__cw,h=G.hero;ticks(2);
      if(UI.heroMark?.attack?.target!==victim || !h.order)return false;
      const x=h.x,z=h.z;__cw.hitMonster(victim,1e6,'sword',0,0,null);ticks(2);
      return !h.attackOrder && !h.target && h.order && (h.x!==x || h.z!==z) &&
        !UI.heroMark && !UI.inspectRing.visible && !UI.heroDeny})()''')
    here=js('''(()=>{const h=game.hero;view(h.x,h.z,2);return point(h.x,h.y,h.z)})()''')
    click(here,'right')
    js('ticks(4)')
    xy=js('''(()=>{const {G,build,TOWER_KINDS}=__cw;
      const i=G.B.pads.findIndex(p=>!p.tower);build(i,TOWER_KINDS[0]);
      const t=window.towerSubject=G.B.pads[i].tower;view(t.x,t.z,1.6);
      return point(t.x,t.y+1,t.z)})()''')
    hover(xy, 'null')
    assert js('__cw.UI.hover.tower===towerSubject && __cw.UI.rangeMesh.visible')
    click(xy)
    assert js('''(()=>{ticks(5);const {UI,R}=__cw;
      return UI.menu?.tower===towerSubject && UI.padMesh.visible && !UI.heroSelected && !UI.inspected &&
        UI.menuRect.y>R.dh*.5 && UI.btns.length===2 && !entryErrors.length})()'''), js('entryErrors')
    key('h','KeyH')
    assert js('ticks(1,0); __cw.UI.heroSelected===game.hero && !__cw.UI.menu && __cw.UI.heroRing.visible')
    xy=js('''(()=>{const h=game.hero; view(h.x,h.z,2.5); ticks(1,0);
      return point(h.x,h.y+.8*h.scale,h.z)})()''')
    hover(xy, 'game.hero')
    for button,mask in [('right',2),('middle',4)]:
        for event,delta in [('mousePressed',16),('mouseMoved',0),('mouseReleased',0)]:
            c.call('Input.dispatchMouseEvent',type=event,x=xy[0]+delta,y=xy[1],button=button,
                   buttons=0 if event=='mouseReleased' else mask,clickCount=1)
            if event=='mouseMoved':
                assert js('''ticks(1,0); !__cw.UI.hoverActor && !__cw.UI.hover &&
                  getComputedStyle(__cw.R.canvas).cursor.endsWith('grabbing')''')
        assert js('ticks(1,0); !__cw.UI.panning && !game.hero.order')
    print('Hover lighting, attack orders, cursors, camera gestures, inspection, box exclusion, tower panel and captain selection passed')


if __name__=='__main__':
    with browser_profile() as profile,chromium_page(profile) as client:
        check(client,Path(sys.argv[1]) if len(sys.argv)>1 else None)
