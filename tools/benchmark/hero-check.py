"""Exercise hero controls and ground combat in the actual packaged page (Chromium + websocket-client)."""
import json
import math
from pathlib import Path
import time

from run import browser_profile, chromium_page

HTML = (Path(__file__).resolve().parents[2] / 'index.html').as_uri()


def wait(c, expression):
    end = time.monotonic() + 45
    while not c.evaluate(expression):
        if time.monotonic() >= end:
            raise AssertionError(expression)
        time.sleep(.05)


def mouse(c, kind, xy, button, buttons):
    c.call('Input.dispatchMouseEvent', type=kind, x=xy[0], y=xy[1], button=button, buttons=buttons, clickCount=1)


def click(c, xy, button='left'):
    mouse(c, 'mousePressed', xy, button, 1 if button == 'left' else 2)
    mouse(c, 'mouseReleased', xy, button, 0)


def drag(c, start, end, button='left'):
    buttons = {'left': 1, 'right': 2, 'middle': 4}[button]
    mouse(c, 'mousePressed', start, button, buttons)
    mouse(c, 'mouseMoved', end, 'none', buttons)
    mouse(c, 'mouseReleased', end, button, 0)


def key(c, key):
    c.call('Input.dispatchKeyEvent', type='keyDown', key=key)
    c.call('Input.dispatchKeyEvent', type='keyUp', key=key)


def boot(c, hash_value):
    c.call('Page.navigate', url='about:blank')
    c.call('Page.navigate', url=HTML + '#' + hash_value)
    wait(c, "window.__cw?.G.phase === 'play'")
    return c.evaluate('''(() => {const {G,heroFloor}=__cw, h=G.hero, b=G.B;
      if(!h || __cw.UI.heroSelected!==h || h.hp!==h.maxHp || G.men.includes(h) || !Number.isFinite(heroFloor(b,h.x,h.z,h.rad)))
        throw Error('missing or blocked stage hero');
      return {id:b.custom?.id ?? 'random', mirror:b.mirrored, gate:b.gate.id, distance:Math.hypot(h.x-b.gate.x,h.z-b.gate.z)};
    })()''')


def advance(c, frames):
    c.evaluate(f'for(let i=0;i<{frames};i++)__cw.step(1/60);__cw.tick(0,true)')


def screen(c, point):
    return c.evaluate('''(p=>{const {UI,R}=__cw,v=UI.proj(...p);return [v.x/R.dpr,v.y/R.dpr]})''' + '(' + json.dumps(point) + ')')


def hero_point(c):
    return c.evaluate('(()=>{const h=__cw.G.hero;return [h.x,h.y+.9,h.z]})()')


def quiet(c):
    c.evaluate('''Object.assign(__cw.G,{nextIn:1e8,spawning:false,gateSupport:null});__cw.G.queue.length=__cw.G.mons.length=0;__cw.AI.think=1e8''')


def hud_overlay(c):
    # Observe the real canvas drawing, not just the UI command state.
    return c.evaluate('''(() => {const {UI,PX}=__cw,ctx=UI.ctx,events={arrows:[],trail:[],swords:[],attackTrail:[],blocked:0,bar:null};
      const icon=PX.icon,fill=ctx.fillRect;
      events.brackets=[];
      try {
        PX.icon=function(c,name,x,y,s){
          if(name==='moveBracket'||name==='attackBracket'){
            const t=c.getTransform();
            events.brackets.push([name,Math.round(x)*t.a,Math.round(y)*t.d]);
          }
          if(name==='moveTrail')events.trail.push([x+2*s,y+2*s]);
          if(name==='attackTrail')events.attackTrail.push([x+2*s,y+2*s]);
          if(name==='moveBlocked')events.blocked++;
          if(name==='moveArrow'||name==='attackSword'){
            const t=c.getTransform();events.markPixel=s*Math.hypot(t.a,t.b);
            events.tipY=(y+PX.iconSize(name)[1]*s)*t.d;
            (name==='attackSword'?events.swords:events.arrows).push([t.e,t.f]);
          }
          return icon(...arguments);
        };
        ctx.fillRect=function(x,y,w,h){if(ctx.fillStyle==='#4eae9d')events.bar=[w,h];return fill.call(this,x,y,w,h);};
        UI.draw();
      } finally {PX.icon=icon;delete ctx.fillRect;}
      return events;
    })()''')


def marker_animation(c, icon, trail):
    # Observe a complete downstroke and rebound without moving the target or camera.
    remaining = c.evaluate('__cw.UI.heroMark.t')
    frames = []
    for elapsed in (0,.23,.46):
        c.evaluate(f'__cw.UI.heroMark.t={remaining-elapsed}')
        hud = hud_overlay(c)
        brackets = hud['brackets']
        expected = 'moveBracket' if icon == 'arrows' else 'attackBracket'
        assert len(brackets) == 4 and all(name == expected for name,x,y in brackets)
        _,x,y = brackets[0]
        assert {(a,b) for _,a,b in brackets} == {(x,y),(-x,y),(x,-y),(-x,-y)} and x*y != 0
        frames.append(hud)
    c.evaluate(f'__cw.UI.heroMark.t={remaining}')
    high,low,back = frames
    assert high[icon] == low[icon] == back[icon] and math.isclose(high['tipY'],back['tipY'])
    assert high['tipY'] < low['tipY'] < 0
    for axis in (1,2):
        assert abs(low['brackets'][0][axis]) < min(abs(h['brackets'][0][axis]) for h in (high,back))
    # Zoom the same live command, measuring its canvas transform and trail clearance.
    old = c.evaluate('(()=>{const {x,z,zoom}=__cw.CAM;return [x,z,zoom]})()')
    center = c.evaluate('''(()=>{const m=__cw.UI.heroMark,p=m.attack?.target||m.goal;
      return [(p.x+m.h.x)/2,(p.z+m.h.z)/2]})()''')
    pix = c.evaluate('Math.max(1,Math.round(__cw.R.dh/__cw.R.ih))')
    for zoom, scale in ((.38,.75), (1,1), (1.5,1.3), (2,1.6), (3,2.2)):
        c.evaluate('__cw.lock=' + json.dumps(center + [zoom]) + ';__cw.tick(0,false)')
        hud = hud_overlay(c)
        assert len(hud[icon]) == 1 and math.isclose(hud['markPixel'],pix*scale,abs_tol=1e-5), (zoom,hud)
        if zoom >= 1:
            assert abs(math.dist(hud[icon][0],hud[trail][0]) - 14*pix*scale) < .71, (zoom,hud)
    c.evaluate('__cw.lock=' + json.dumps(old) + ';__cw.tick(0,false);delete __cw.lock')


def controls_and_battle(c):
    quiet(c)
    key(c, 'h')
    advance(c, 1)
    key(c, 'Escape')
    advance(c, 1)
    assert c.evaluate('!!__cw.UI.heroRect && !__cw.UI.heroSelected && __cw.G.hbars.some(b=>b.hero && b.f===1)')
    assert hud_overlay(c)['bar'], 'unselected full-health hero crest was not drawn'
    pos = screen(c, hero_point(c))
    click(c, pos)
    assert c.evaluate('__cw.G.hero===__cw.UI.heroSelected && !__cw.UI.manual')
    advance(c, 1)
    assert c.evaluate('Boolean(__cw.UI.heroRing.visible && __cw.UI.heroRect)')
    assert c.evaluate('__cw.G.hbars.some(b=>b.hero)')
    bar = hud_overlay(c)['bar']
    pix = c.evaluate('Math.max(1,Math.round(__cw.R.dh/__cw.R.ih))')
    assert bar == [21 * pix, 3 * pix], bar
    key(c, 'Escape')
    drag(c, [pos[0]-34,pos[1]-26], [pos[0]+32,pos[1]+34])
    assert c.evaluate('__cw.G.hero===__cw.UI.heroSelected')
    # Find a dry, off-road spot near the keep and issue a real mouse order.
    offroad = c.evaluate('''(() => {const {G,heroFloor,planHeroPath}=__cw,b=G.B,h=G.hero;
      for(let d=3;d<7;d+=.6) for(let i=0;i<16;i++) {const x=h.x+Math.cos(i*.3927)*d,z=h.z+Math.sin(i*.3927)*d;
        const y=heroFloor(b,x,z,h.rad); if(b.dRoadAt(x,z)>1.7 && Number.isFinite(y) && planHeroPath(b,h,x,z)) return [x,y,z];}
      throw Error('no off-road test point');})()''')
    click(c, screen(c, offroad), 'right')
    assert c.evaluate('Boolean(__cw.G.hero.order && __cw.UI.heroMark?.order===__cw.G.hero.order && __cw.UI.heroMark.route.length===__cw.G.hero.order.path.length && !__cw.UI.heroMark.goal.adjusted)')
    c.evaluate('window.viewBeforeDrag=[__cw.CAM.yaw,__cw.CAM.elev,__cw.CAM.mx,__cw.CAM.mz];window.orderBeforeDrag=__cw.G.hero.order')
    drag(c, [680,430], [718,437], 'right')
    assert c.evaluate("""(() => {const {CAM,G}=__cw,[yaw,elev,x,z]=viewBeforeDrag;
      return CAM.yaw===yaw && CAM.elev===elev && Math.hypot(CAM.mx-x,CAM.mz-z)>.1 && G.hero.order===orderBeforeDrag;})()""")
    # Crossing the drag threshold still counts when the pointer returns to its starting point.
    mouse(c, 'mousePressed', [680,430], 'right', 2)
    mouse(c, 'mouseMoved', [718,437], 'none', 2)
    mouse(c, 'mouseMoved', [680,430], 'none', 2)
    mouse(c, 'mouseReleased', [680,430], 'right', 0)
    assert c.evaluate('__cw.G.hero.order===orderBeforeDrag')
    drag(c, [680,430], [718,437], 'middle')
    assert c.evaluate("""(() => {const {CAM,G}=__cw,[yaw,elev]=viewBeforeDrag;
      return Math.abs(yaw-CAM.yaw-38*.007*.75)<1e-8 && Math.abs(CAM.elev-elev-7*.0055*.75)<1e-8 &&
        G.hero.order===orderBeforeDrag;})()""")
    advance(c, 270)
    assert math.dist(hero_point(c)[::2], offroad[::2]) < .14
    assert c.evaluate('!__cw.G.hero.order && !__cw.G.hero.onRoad')

    # Start an isolated road encounter; no tower needs to own the hero or the damage.
    c.evaluate('''(() => {const {G,spawnMonster,heroFloor}=__cw,B=G.B,h=G.hero;
      const r=B.routes.find(r=>r.gate===B.gate);const i=Math.floor((r.L-7)/.3);
      const x=r.px[i], z=r.pz[i], hx=r.px[i+2], hz=r.pz[i+2];
      const y=heroFloor(B,hx,hz,h.rad);if(!Number.isFinite(y))throw Error('combat point blocked');
      Object.assign(h,{x:hx,y,z:hz,holdX:hx,holdZ:hz,scan:0,cd:0});
      window.foe=spawnMonster('skel',{route:r.id,s:i*.3,lat:0,hpMul:10});foe.spdMul=0;foe.vis=true;foe.cd=0;
    })()''')
    advance(c, 72)
    assert c.evaluate('foe.hp < foe.maxHp && __cw.G.hero.hp < __cw.G.hero.maxHp && foe.foe===__cw.G.hero')
    # Test immediate cancellation of a wind-up with a mouse move; the immobile test enemy cannot follow.
    c.evaluate('(()=>{Object.assign(__cw.G.hero,{atk:.25,struck:false})})()')
    click(c, screen(c, offroad), 'right')
    assert c.evaluate('Boolean(__cw.G.hero.order && __cw.G.hero.atk===-1 && !__cw.G.hero.target)')
    advance(c, 300)
    assert math.dist(hero_point(c)[::2], offroad[::2]) < .14
    assert c.evaluate('!foe.foe && !__cw.G.hero.order && !__cw.G.hero.target && __cw.G.phase===\'play\'')
    # Right-clicking an enemy replaces the move preview and lands a real melee hit.
    hp = c.evaluate('foe.hp')
    point = screen(c, c.evaluate('[foe.x,foe.y+.7,foe.z]'))
    click(c, screen(c, offroad), 'right')
    assert hud_overlay(c)['arrows']
    click(c, point, 'right')
    overlay = hud_overlay(c)
    assert not overlay['arrows'] and not overlay['trail'] and not overlay['blocked']
    assert len(overlay['swords']) == 1 and overlay['attackTrail']
    advance(c, 1)
    assert c.evaluate('__cw.UI.heroMark.path===__cw.G.hero.order.path')
    marker_animation(c, 'swords', 'attackTrail')
    # Even between path updates the marker and the start of the dotted line track the feet.
    before = hud_overlay(c)
    expected = c.evaluate('foe.x+=1.25;__cw.UI.proj(foe.x,foe.y+.05,foe.z)')
    moved = hud_overlay(c)
    c.evaluate('foe.x-=1.25')
    assert moved['swords'] != before['swords'] and moved['attackTrail'] != before['attackTrail']
    assert math.dist(moved['swords'][0], [expected['x'],expected['y']]) < .71
    assert abs(math.dist(moved['swords'][0], moved['attackTrail'][0]) - 14*moved['markPixel']) < .71
    advance(c, 300)
    assert c.evaluate('!__cw.UI.heroMark && __cw.UI.inspectRing.visible')
    assert c.evaluate('''__cw.UI.heroSelected===__cw.G.hero && __cw.G.hero.attackOrder?.target===foe &&
        __cw.G.hero.target===foe && !__cw.G.hero.order && foe.foe===__cw.G.hero''') and 0 < c.evaluate('foe.hp') < hp
    c.evaluate('''(() => {const h=__cw.G.hero;window.fallen=h;Object.assign(h,{x:foe.x,y:foe.y,z:foe.z+.25,hp:1e-3,hitAt:__cw.G.t,scan:0,atk:-1,cd:10});
      Object.assign(foe,{atk:-1,cd:0,foe:null});})()''')
    advance(c, 105)
    assert c.evaluate("fallen.dead && __cw.G.phase==='play' && __cw.G.hero!==fallen && __cw.UI.heroSelected===__cw.G.hero && __cw.G.hero.hp===__cw.G.hero.maxHp && Math.hypot(__cw.G.hero.x-__cw.G.B.gate.x,__cw.G.hero.z-__cw.G.B.gate.z)<6")


def ally_focus_and_recovery(c):
    quiet(c)
    key(c, 'Escape')
    # Inspect the focus texture with an isolated enemy and an unselected hero.
    c.evaluate('''(() => {const {G,spawnMonster}=__cw,h=G.hero,r=G.B.routes.find(r=>r.gate===G.B.gate);
      const m=spawnMonster('skel',{route:r.id,s:r.L-18,lat:0});m.vis=true;m.spdMul=0;
      __cw.lock=[(h.x+m.x)/2,(h.z+m.z)/2,1];})()''')
    advance(c, 1)
    assert c.evaluate('''(() => {const {G,R,CAM,UI}=__cw,h=G.hero,m=G.mons[0],sc=64/R.focusSpan;
      const texel=u=>R.focusData[4*(Math.round((u.x-CAM.x)*sc+32)+64*Math.round((u.z-CAM.z)*sc+32))];
      return !UI.heroSelected && Math.hypot(h.x-m.x,h.z-m.z)>9 && texel(h)===255 && texel(m)===0;})()''')
    quiet(c)
    c.evaluate('''(() => {const {G,build,spawnMonster,hitMonster,heroFloor}=__cw,B=G.B,h=G.hero;
      const i=B.pads.findIndex(p=>p.route && p.s>8 && p.s<p.route.L-10); build(i,'guard',0);
      const f=G.men.find(f=>f.onRoad && !f.dead);
      if(!f)throw Error('missing road guard');
      const r=f.tower.pad.route,m=spawnMonster('bomber',{route:r.id,s:f.tower.pad.s,lat:0});m.vis=true;
      const y=heroFloor(B,m.x,m.z,h.rad);if(!Number.isFinite(y))throw Error('blocked bomb fixture');
      Object.assign(h,{x:m.x,y,z:m.z,holdX:m.x,holdZ:m.z});
      const before=f.hp;hitMonster(m,1e4,'blast',0,0,null);
      if(h.hp>=h.maxHp||f.hp>=before||f.dead||h.hitAt!==G.t||f.hitAt!==G.t)throw Error('blast must damage both and restart recovery delay');
      // Use a common missing-health fraction to compare recovery speed.
      h.hp=h.maxHp*.4; f.hp=f.maxHp*.4; window.testGuard=f;})()''')
    advance(c, 230)
    assert c.evaluate('Math.abs(__cw.G.hero.hp/__cw.G.hero.maxHp-.4)<1e-6 && Math.abs(testGuard.hp/testGuard.maxHp-.4)<1e-6')
    advance(c, 70)
    # The captain's HP aura must not multiply the guard's fixed 4.96 HP/s.
    gains = c.evaluate('[__cw.G.hero,testGuard].map(u=>u.hp-.4*u.maxHp)')
    assert math.isclose(gains[0], 67.2, abs_tol=.01) and math.isclose(gains[1], 4.96, abs_tol=.01), gains
    # Re-engage without taking further damage: merely holding an enemy must not stop healing.
    c.evaluate('''(() => {const {G,spawnMonster}=__cw,h=G.hero,f=testGuard,p=f.tower.pad;
      const m=spawnMonster('skel',{route:p.route.id,s:p.s,lat:0,hpMul:100});
      m.vis=true;m.spdMul=0;m.cd=1e3;h.cd=f.cd=1e3;
    })()''')
    advance(c, 15)
    assert c.evaluate('Boolean(__cw.G.hero.target && testGuard.target)')
    during = c.evaluate('[__cw.G.hero.hp,testGuard.hp]')
    advance(c, 280)
    assert all(a>b for a,b in zip(c.evaluate('[__cw.G.hero.hp,testGuard.hp]'),during))
    c.evaluate('for(const m of __cw.G.mons)m.dead=true')
    advance(c, 230)
    assert all(a>b for a,b in zip(c.evaluate('[__cw.G.hero.hp,testGuard.hp]'),during))
    advance(c, 430)
    assert c.evaluate('__cw.G.hero.hp===__cw.G.hero.maxHp && testGuard.hp===testGuard.maxHp')
    c.evaluate('delete __cw.lock')


def lakevale_town_gate(c):
    quiet(c)
    north, south = c.evaluate('''(() => {const {G,heroFloor,planHeroPath}=__cw,B=G.B,h=G.hero;
      const g=B.custom.props.find(p=>p.kind==='valeGate'), x=g.x,z=g.z, rad=h.rad;
      const floor=(x,z)=>heroFloor(B,x,z,rad);
      for(const u of [-5,-2.34,2.34,5])if(Number.isFinite(floor(x+u,z)))throw Error('wall or tower allows passage');
      if(!Number.isFinite(floor(x,z)))throw Error('open town arch blocks movement');
      const a=[x,floor(x,z-3.7),z-3.7], b=[x,floor(x,z+3.7),z+3.7];
      if(!Number.isFinite(a[1])||!Number.isFinite(b[1]))throw Error('town gate approach is blocked');
      Object.assign(h,{x:a[0],y:a[1],z:a[2],holdX:a[0],holdZ:a[2],order:null});
      if(planHeroPath(B,h,b[0],b[2])?.length!==1)throw Error('town arch requires a detour');
      __cw.lock=[x,z,1];return [a,b];})()''')
    key(c, 'h')
    advance(c, 1)
    for p in (south, north):
        click(c, screen(c, p), 'right')
        assert c.evaluate('Boolean(__cw.G.hero.order?.path.length===1 && __cw.UI.heroMark?.order===__cw.G.hero.order && __cw.UI.heroMark.route.length===1 && !__cw.UI.heroMark.goal.adjusted)')
        advance(c, 180)
        assert math.dist(hero_point(c)[::2], p[::2]) < .15
    c.evaluate('delete __cw.lock')


def gates(c):
    # Walk both ways through each arched opening; the tower next to it stays solid.
    quiet(c)
    spawn = c.evaluate('(()=>{const {x,y,z,holdX,holdZ}=__cw.G.hero;return {x,y,z,holdX,holdZ}})()')
    for i in range(c.evaluate('__cw.G.B.gateWalk.length')):
        outside, inside = c.evaluate(f'''(() => {{const {{G,heroFloor}}=__cw,B=G.B,h=G.hero,g=B.gateWalk[{i}];
          const point=(a,b)=>{{let x=g.x+a*g.c+b*g.s,z=g.z-a*g.s+b*g.c;
            if(B.mirrored)[x,z]=[z,x]; return [x,heroFloor(B,x,z,h.rad),z];}};
          const p=point(0,2.65), q=point(0,-2.6), r=g.solids[0];
          if(!Number.isFinite(p[1])||!Number.isFinite(q[1])||Number.isFinite(point((r[0]+r[1])/2,(r[2]+r[3])/2)[1]))
            throw Error('gate floor or tower blocker mismatch');
          Object.assign(h,{{x:p[0],y:p[1],z:p[2],holdX:p[0],holdZ:p[2],order:null}});
          return [p,q];}})()''')
        key(c, 'h')
        c.evaluate('__cw.lock=' + json.dumps([outside[0], outside[2], 1]))
        advance(c, 1)
        for target in (inside, outside):
            click(c, screen(c, target), 'right')
            assert c.evaluate('Boolean(__cw.G.hero.order?.path.length===1 && !__cw.UI.heroMark?.goal?.adjusted)'), (i, target)
            advance(c, 240)
            assert math.dist(hero_point(c)[::2], target[::2]) < .15, (i, target, hero_point(c))
    c.evaluate('delete __cw.lock; void Object.assign(__cw.G.hero,' + json.dumps(spawn) + ')')


def detour(c):
    # Require a non-straight path around an actual solid pad, then traverse it using mouse input.
    quiet(c)
    end, pad = c.evaluate('''(() => {const {G,heroFloor,planHeroPath}=__cw,B=G.B,h=G.hero;
      for(const p of B.pads) for(let i=0;i<8;i++) {
        const dx=Math.cos(i*Math.PI/4)*2.5,dz=Math.sin(i*Math.PI/4)*2.5;
        const x=p.x+dx,z=p.z+dz,gx=p.x-dx,gz=p.z-dz,rad=h.rad;
        const y=heroFloor(B,x,z,rad), gy=heroFloor(B,gx,gz,rad);
        if(!Number.isFinite(y)||!Number.isFinite(gy))continue;
        const route=planHeroPath(B,{x,y,z,rad},gx,gz);if(!route || route.length<2)continue;
        Object.assign(h,{x,y,z,holdX:x,holdZ:z});return [[gx,gy,gz],[p.x,p.y,p.z]];
      }throw Error('no pad detour')})()''')
    key(c, 'h')
    advance(c, 1)
    click(c, screen(c, end), 'right')
    assert c.evaluate('''(() => {const {G,UI}=__cw,m=UI.heroMark,o=G.hero.order;
      if(o?.path.length<2 || m?.order!==o || m.route.length!==o.path.length || m.at) return false;
      const pts=m.route.flatMap(s=>s.points).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.z-a[i-1].z)>.01);
      const a=pts[0],b=pts[pts.length-1];
      return pts.some(p=>Math.abs((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x))>.18);
    })()''')
    marker_animation(c, 'arrows', 'trail')
    initial_hud = hud_overlay(c)
    assert len(initial_hud['arrows']) == 1 and initial_hud['trail'] and not initial_hud['blocked']
    # Dots are anchored at the destination. Only the tail near the moving hero disappears.
    advance(c, 45)
    during = hud_overlay(c)
    here = c.evaluate('(()=>{const h=__cw.G.hero;return __cw.UI.proj(h.x,h.y+.05,h.z)})()')
    assert 0 < len(during['trail']) < len(initial_hud['trail']) and len(during['arrows']) == 1
    # The camera can follow the hero. Compare dots relative to the pixel-snapped arrow.
    dx,dy = (b-a for a,b in zip(initial_hud['arrows'][0],during['arrows'][0]))
    assert all(math.dist((x+dx,y+dy),p)<1.42 for (x,y),p in zip(initial_hud['trail'],during['trail']))
    step = c.evaluate('5.5*Math.max(1,Math.round(__cw.R.dh/__cw.R.ih))')
    assert step <= math.dist(during['trail'][-1], [here['x'], here['y']]) <= 2.1*step
    # The destination marker and its bent route expire together while the order is still moving.
    advance(c, 31)
    assert c.evaluate('Boolean(__cw.G.hero.order && __cw.UI.heroMark)')
    advance(c, 12)
    assert c.evaluate('Boolean(__cw.G.hero.order && !__cw.UI.heroMark)')
    faded_hud = hud_overlay(c)
    assert not faded_hud['brackets'] and not faded_hud['arrows'] and not faded_hud['trail'] and not faded_hud['blocked']
    advance(c, 400)
    assert math.dist(hero_point(c)[::2], end[::2]) < .15
    # Clicking the solid pad redirects to a nearby legal ground point and shows only its adjusted destination.
    click(c, screen(c, pad), 'right')
    fallback = c.evaluate('''(() => {const {UI,G,heroFloor}=__cw,m=UI.heroMark,h=G.hero;
      if(!m || !m.goal?.adjusted || m.at || UI.heroDeny || !h.order || m.order!==h.order || m.route.length!==h.order.path.length)
        throw Error('missing adjusted destination/path marker');
      if(m.goal.x!==h.holdX || m.goal.z!==h.holdZ)
        throw Error('fallback must move to its adjusted hold point');
      return [m.goal.x,m.goal.z];})()''')
    assert 1.36 < math.dist(fallback, pad[::2]) < 3.6
    expected = c.evaluate('(()=>{const m=__cw.UI.heroMark.goal;return __cw.UI.proj(m.x,m.y+.05,m.z)})()')
    adjusted_hud = hud_overlay(c)
    assert len(adjusted_hud['arrows']) == 1 and not adjusted_hud['blocked']
    # Very short adjustments leave no room between the arrow and the hero for a dot.
    feet = c.evaluate('(()=>{const h=__cw.G.hero;return __cw.UI.proj(h.x,h.y+.05,h.z)})()')
    if not adjusted_hud['trail']:
        assert math.dist([feet['x'],feet['y']],[expected['x'],expected['y']]) < (14+5.5)*step/5.5
    assert math.dist(adjusted_hud['arrows'][0], [expected['x'], expected['y']]) < .71  # rounded to the pixel
    # Hold the HUD clock to observe arrival before the marker expires.
    assert c.evaluate('''(() => {const {G,UI,step}=__cw;for(let i=0;i<180 && G.hero.order;i++)step(1/60,0);
      return !G.hero.order && Boolean(UI.heroMark);})()''')
    completed = hud_overlay(c)
    assert len(completed['arrows']) == 1 and not completed['trail'] and not completed['blocked']
    feet = c.evaluate('(()=>{const h=__cw.G.hero;return __cw.UI.proj(h.x,h.y+.05,h.z)})()')
    assert math.dist(completed['arrows'][0], [feet['x'],feet['y']]) < .71
    assert math.dist(hero_point(c)[::2], fallback) < .05


def crossings(c):
    quiet(c)
    bridge = c.evaluate('''(() => {const {G,heroFloor,planHeroPath}=__cw,B=G.B,h=G.hero;
      for(const r of B.roadSegs) for(const b of r.bridges) for(let i=12;i<19;i++) for(let j=12;j<19;j++){
        const a=b.i-i,k=b.i+j;if(a<0||k>=r.n)continue;
        const x=r.px[a],z=r.pz[a],y=heroFloor(B,x,z,h.rad),gy=heroFloor(B,r.px[k],r.pz[k],h.rad);
        if(Number.isFinite(y)&&Number.isFinite(gy)&&planHeroPath(B,{x,y,z,rad:h.rad},r.px[k],r.pz[k])) {
          Object.assign(h,{x,y,z,holdX:x,holdZ:z}); return [[r.px[k],gy,r.pz[k]],[r.px[b.i],r.py[b.i],r.pz[b.i]]];}
      }throw Error('no walkable bridge')})()''')
    key(c, 'h')
    advance(c, 1)
    click(c, screen(c, bridge[0]), 'right')
    assert c.evaluate('Boolean(__cw.G.hero.order)')
    nearest = math.inf; height = None
    for _ in range(90):
        c.evaluate('for(let i=0;i<5;i++)__cw.step(1/60)')
        x, y, z = hero_point(c)
        d = math.dist((x,z),bridge[1][::2])
        if d < nearest: nearest, height = d, y - .9
        if not c.evaluate('Boolean(__cw.G.hero.order)'): break
    assert math.dist(hero_point(c)[::2], bridge[0][::2]) < .15
    assert nearest < .85 and abs(height - bridge[1][1]) < .21, (nearest,height,bridge)
    # A shore click in shallow water snaps to the dry bank; a deep-lake click still fails.
    shore = c.evaluate('''(() => {const {G,heroFloor}=__cw,B=G.B,h=G.hero;
      for(let z=-2;z<5;z+=.5) for(let x=-16;x<-9;x+=.3) {
        const y=B.waterSurfaceAt(x,z,0); if(!Number.isFinite(y)||y<B.heightAt(x,z)+.18||B.dRoadAt(x,z)<2.5)continue;
        for(let d=2;d<=3.4;d+=.3) {const lx=x-d,ly=heroFloor(B,lx,z,h.rad); if(!Number.isFinite(ly))continue;
          Object.assign(h,{x:lx,y:ly,z,holdX:lx,holdZ:z}); __cw.lock=[x,z,1]; return [x,y,z];}
      }throw Error('no shallow shore sample')})()''')
    advance(c, 1)
    click(c, screen(c, shore), 'right')
    c.evaluate('window.shore=' + json.dumps(shore))
    assert c.evaluate('''(() => {const {G,UI,heroFloor}=__cw,m=UI.heroMark,h=G.hero;
      return !!(m?.goal?.adjusted && !m.at && h.order && Math.hypot(m.goal.x-window.shore[0],m.goal.z-window.shore[2]) <= 3.501
        && Number.isFinite(heroFloor(G.B,m.goal.x,m.goal.z,h.rad)) && G.B.waterSurfaceAt(window.shore[0],window.shore[2],0)>G.B.heightAt(window.shore[0],window.shore[2]));})()''')
    advance(c, 180)
    # Aim at the visible surface of the oasis, not an artificially dry inland level.
    c.evaluate('__cw.lock=[0,0,1]')
    advance(c, 1)
    y = c.evaluate('__cw.G.B.seaLevel')
    click(c, screen(c, [0,y,0]), 'right')
    assert c.evaluate('__cw.UI.heroDeny > 0 && __cw.UI.heroMark && !__cw.UI.heroMark.goal && __cw.UI.heroMark.at && !__cw.G.hero.order')
    rejected_hud = hud_overlay(c)
    assert rejected_hud['blocked'] == 1 and not rejected_hud['brackets'] and not rejected_hud['arrows'] and not rejected_hud['trail']


def settings_and_camera(c):
    # Drive the actual frame loop with a fixed clock, including its 3x substeps.
    c.call('Page.enable')
    script = c.call('Page.addScriptToEvaluateOnNewDocument', source="""
      window.addEventListener('cw-ready', () => {
        let pending, now = performance.now();
        window.requestAnimationFrame = callback => { pending = callback; return 0; };
        window.stepFrames = count => { for (let i=0;i<count;i++) pending(now += 1000/60); };
      }, {once:true});
    """)['identifier']
    try:
        boot(c, 'seed=4&map=stonebound_forest')
        c.evaluate('stepFrames(1);__cw.DIRECTOR.clear()')
        quiet(c)

        def held_camera(speed):
            c.evaluate(f"""__cw.G.speed={speed};Object.assign(__cw.CAM,{{x:0,z:0,mx:0,mz:0,
              zoom:1,mzoom:1,man:true,yaw:Math.PI/4,elev:38*Math.PI/180,za:null}})""")
            c.call('Input.dispatchKeyEvent', type='keyDown', key='w', code='KeyW')
            c.evaluate('stepFrames(12)')
            c.call('Input.dispatchKeyEvent', type='keyUp', key='w', code='KeyW')
            c.call('Input.dispatchKeyEvent', type='keyDown', key='e', code='KeyE')
            c.evaluate('stepFrames(12)')
            c.call('Input.dispatchKeyEvent', type='keyUp', key='e', code='KeyE')
            return c.evaluate('[__cw.CAM.mx,__cw.CAM.mz,__cw.CAM.yaw]')

        normal, fast = held_camera(1), held_camera(3)
        assert math.hypot(*normal[:2]) > .1 and normal[2] > math.pi/4 + .1
        assert math.dist(normal, fast) < 1e-8, (normal, fast)

        def control(node_id):
            pos = c.evaluate("""(() => {const e=document.getElementById(%s);
              e.scrollIntoView({block:'nearest'});
              const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()""" % json.dumps(node_id))
            click(c, pos)

        key(c, 'h')
        c.evaluate('window.battleState=()=>JSON.stringify([__cw.G.t,__cw.G.nextIn,__cw.G.gold,__cw.G.speed,__cw.CAM.x,__cw.CAM.z,__cw.CAM.yaw,__cw.G.hero.order]);window.beforeMenu=battleState()')
        control('battle-settings-button')
        assert c.evaluate("__cw.G.paused && document.getElementById('battle-settings').open")
        for k in ('Tab', 'p', '1', 'w'):
            key(c, k)
        c.call('Input.dispatchKeyEvent', type='keyDown', key='Enter', code='Enter', windowsVirtualKeyCode=13)
        c.call('Input.dispatchKeyEvent', type='keyUp', key='Enter', code='Enter', windowsVirtualKeyCode=13)
        # Enter may activate the focused menu control. Reopen if it activated Return.
        assert c.evaluate('battleState()===beforeMenu && __cw.UI.heroSelected===__cw.G.hero')
        if not c.evaluate("document.getElementById('battle-settings').open"):
            control('battle-settings-button')
        mouse(c, 'mousePressed', [110,325], 'right', 2)
        mouse(c, 'mouseMoved', [150,340], 'none', 2)
        mouse(c, 'mouseReleased', [150,340], 'right', 0)
        c.evaluate('stepFrames(8)')
        assert c.evaluate('battleState()===beforeMenu && __cw.G.paused')

        control('settings-tab-controls')
        assert c.evaluate("!document.getElementById('settings-controls').hidden && document.getElementById('settings-orbit').value==='100'")
        control('settings-orbit')
        c.call('Input.dispatchKeyEvent', type='keyDown', key='End', code='End', windowsVirtualKeyCode=35)
        c.call('Input.dispatchKeyEvent', type='keyUp', key='End', code='End', windowsVirtualKeyCode=35)
        assert c.evaluate("JSON.parse(localStorage.getItem('cinderwatch.cameraControls')).orbit===2")
        control('settings-reset-camera')
        assert c.evaluate("JSON.parse(localStorage.getItem('cinderwatch.cameraControls')).orbit===1")
        control('settings-tab-tests')
        assert c.evaluate("!__cw.UI.showFps && !__cw.UI.hud.some(b=>b.id==='testWin' || b.id==='fps')")
        control('settings-fps')
        assert c.evaluate('__cw.UI.showFps')
        control('settings-fps')
        control('settings-return')
        assert c.evaluate('!__cw.G.paused && __cw.G.speed===3 && __cw.UI.heroSelected===__cw.G.hero')
        # The restored button is immediately before speed and toggles only pause.
        pause = c.evaluate("""(() => {const {UI,R}=__cw;UI.draw();
          const p=UI.hud.findIndex(b=>b.id==='pause'), b=UI.hud[p], speed=UI.hud[p+1];
          if (speed?.id!=='speed' || b.x+b.w>speed.x || b.y!==speed.y) throw Error('Pause placement');
          return [(b.x+b.w/2)/R.dpr,(b.y+b.h/2)/R.dpr];})()""")
        click(c, pause)
        assert c.evaluate("__cw.G.paused && __cw.G.speed===3 && !document.getElementById('battle-settings').open")
        control('battle-settings-button')
        control('settings-return')
        assert c.evaluate('__cw.G.paused')
        click(c, pause)
        assert c.evaluate('!__cw.G.paused && __cw.G.speed===3 && __cw.UI.heroSelected===__cw.G.hero')
    finally:
        c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=script)
    print('Settings: modal input isolation, pause restoration, saved sliders, FPS toggle and equal 1x/3x camera movement OK.')


def motion_casualties(c):
    boot(c,'manual=1&seed=4&map=stonebound_forest')
    result=c.evaluate('''(() => {
      const {G,MON,UI,spawnMonster,hitAlly,step}=__cw,hero=G.hero,gate=[hero.x,hero.z];
      const ok=(v,msg)=>{if(!v)throw Error(msg);};
      G.nextIn=1e8;G.gateSupport.timer=0;__cw.lock=[...gate,1];step(1/30);__cw.tick(0,true);
      const group=G.men.filter(f=>f.isSupport), foot=group.find(f=>!f.ranged), bow=group.find(f=>f.ranged);
      ok(foot&&bow,'mixed squad');const r=foot.squad.route;
      const rand=Math.random;
      try {
        for(const [f,n] of [[foot,0],[bow,1]]){
          Math.random=()=>n?.99:.01; hitAlly(f,1e5,0,1,{def:MON.skel});
          ok(f.dead&&G.fallen.includes(f)&&f.fallClip===f.def.motion.deaths[n],'wrong ordinary casualty '+n);
        }
      }finally{Math.random=rand;}
      // Leave an independently animated body behind; the selectable actor respawns at the gate.
      hero.x+=1.5;const deathX=hero.x;UI.heroSelected=hero;hitAlly(hero,1e5,0,1,{def:MON.skel});
      ok(G.fallen.includes(hero)&&hero.x===deathX&&G.hero!==hero&&UI.heroSelected===G.hero&&G.hero.x===gate[0]&&G.hero.hp===G.hero.maxHp,'hero lifecycle');
      const victim=group.find(f=>!f.dead);ok(victim,'third guard');victim.hp=1;
      const boss=spawnMonster('giant',{route:r.id,s:victim.squad.s,lat:0});
      Object.assign(boss,{x:victim.x,z:victim.z,y:victim.y,vis:true,foe:victim,atk:.499,struck:false});
      // Capture the synchronous shatter model call on the real Boss strike (not the fallen renderer).
      const def=victim.def,model=def.model;let shattered=false;
      try{def.model=function(e,...rest){if(e===victim&&e.dead&&!rest.length)shattered=true;return model.call(this,e,...rest);};step(.016);}
      finally{def.model=model;}
      ok(victim.dead&&shattered&&!G.fallen.includes(victim)&&!victim.fallClip,'boss did not shatter guard');
      ok(!G.men.includes(foot)&&!G.men.includes(bow),'dead guards still indexed');
      const skeletons=Array.from({length:36},()=>spawnMonster('skel'));
      const walks=skeletons.map(m=>m.walkClip);ok(new Set(walks).size===3&&walks.every(w=>MON.skel.motion.walks.includes(w)),'three birth gaits');
      for(let i=0;i<150;i++)step(1/30);
      ok(skeletons.every((m,i)=>m.walkClip===walks[i]),'gait changed after spawn');
      ok(!G.fallen.includes(hero)&&!G.fallen.includes(foot)&&!G.fallen.includes(bow),'expired falls retained');
      return true;})()''')
    assert result
    print('Battle motion: both ordinary deaths, Boss shatter, immediate selected hero respawn and three fixed birth gaits OK.')


def check(c):
    c.call('Emulation.setDeviceMetricsOverride',width=1280,height=720,deviceScaleFactor=1,mobile=False)
    a = boot(c,'manual=1&seed=4&map=stonebound_forest')
    assert a['id']=='stonebound_forest' and a['gate']=='main' and a['distance']<6,a
    assert c.evaluate('(()=>{const h=__cw.G.hero;return h.hp===420 && h.dmg===24 && h.stats.moveSpeed===3.25 && h.def.atkT===.60})()')
    gates(c)
    controls_and_battle(c)
    boot(c,'manual=1&seed=4&map=stonebound_forest')
    ally_focus_and_recovery(c)
    boot(c,'manual=1&seed=4&map=stonebound_forest')
    detour(c)
    b = boot(c,'manual=1&seed=4&map=crescent_oasis')
    assert b['id']=='crescent_oasis' and b['gate']=='fort' and b['distance']<6,b
    gates(c)
    crossings(c)
    d = boot(c,'manual=1&seed=4&map=lakevale_pass')
    assert d['id']=='lakevale_pass' and d['gate']=='citadel' and d['distance']<6,d
    gates(c)
    lakevale_town_gate(c)
    r = boot(c,'manual=1&seed=4&map=random&board=1')
    assert r['id']=='random' and r['mirror'] and r['distance']<6,r
    gates(c)
    motion_casualties(c)
    print('Hero: stats, two-way main/secondary and Lakevale town gates, mirrored random, ally-only focus, damage/recovery, combat/retreat/death, arrow/bent overlays/duration, hero crest bar, detour and bridge OK.')


if __name__ == '__main__':
    with browser_profile() as temp, chromium_page(temp) as client:
        check(client)
        settings_and_camera(client)
