"""Build an isolated local benchmark page and measure it in Chromium (websocket-client)."""
from contextlib import contextmanager
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from src import build


def page(path):
    shell = (Path(build.ROOT) / 'src/shell.html').read_text(encoding='utf8')
    panel = (HERE / 'panel.html').read_text(encoding='utf-8-sig')
    shell = shell.replace('<script>/*__THREE__*/', panel + '\n<script>/*__THREE__*/')
    fixtures = [HERE/name for name in ('map.js', 'fixture.js', 'guard-check.js', 'panel.js')]
    path.write_text(build.battle_page(shell, fixtures, 'benchmark'), encoding='utf8')


class CDP:
    def __init__(self, ws):
        self.ws, self.seq = ws, 0
        self.on_event = None

    def call(self, method, **params):
        self.seq += 1
        self.ws.send(json.dumps(dict(id=self.seq, method=method, params=params)))
        while True:
            m = json.loads(self.ws.recv())
            if self.on_event and 'method' in m:
                self.on_event(m['method'], m.get('params', {}))
            if m.get('method') in ('Inspector.targetCrashed', 'Inspector.detached'):
                raise RuntimeError(str(m))
            if m.get('id') == self.seq:
                if 'error' in m:
                    raise RuntimeError(str(m['error']))
                return m['result']

    def evaluate(self, expression):
        r = self.call('Runtime.evaluate', expression=expression, awaitPromise=True, returnByValue=True)
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', r['exceptionDetails'])))
        return r['result'].get('value')


@contextmanager
def browser_profile():
    profile = tempfile.TemporaryDirectory(prefix='cw-benchmark-')
    try:
        yield profile.name
    finally:
        # On Windows Chrome's crash reporter can retain a profile file briefly after exit.
        for attempt in range(10):
            try:
                profile.cleanup()
                break
            except PermissionError:
                if attempt == 9:
                    print('Warning: temporary browser profile still locked:', profile.name, file=sys.stderr)
                    break
                time.sleep(.25)


def campaign_check(c, html, screenshot):
    # Do not pass map/seed: exercise the default campaign, not a pinned fixture.
    c.call('Page.navigate', url=html.as_uri()+'#batch=1&manual=1&lang=zh')
    end=time.monotonic()+90
    while not c.evaluate('Boolean(window.__cw)'):
        if time.monotonic()>end: raise RuntimeError('Campaign boot timed out')
        time.sleep(.1)
    assert c.evaluate("__cw.G.B.custom.id==='stonebound_forest' && __cw.G.hero && __cw.G.hero.hp===__cw.G.hero.maxHp")

    assert c.evaluate("__cw.G.maxLives===9999 && __cw.G.gold===460 && __cw.G.stage.battle.waves===9999 && __cw.G.gateSupport.roster.length===2")
    # Dispatch through the normal simulation, not by instantiating a test soldier.
    assert c.evaluate("""(() => {const {G,step}=__cw;G.gateSupport.timer=0;step(1/30);
      const squad=G.gateSupport.squads[0], ids=new Set(squad.members.map(f=>f.def.id));
      return ids.size===2 && squad.members.length>=3 && squad.members.length<=6 &&
        squad.members.every(f=>!f.def.hero && f.hp===f.def.stats.maxHp && f.dmg===f.def.stats.attackPower);})()""")

    def click_control(node_id):
        x,y=c.evaluate("""(()=>{const el=document.getElementById(%s);
          if (!el.getClientRects().length || el.disabled) throw Error('Control is unavailable: '+el.id);
          const {x,y,width,height}=el.getBoundingClientRect();return [x+width/2,y+height/2];})()""" % json.dumps(node_id))
        for event in ('mousePressed','mouseReleased'):
            c.call('Input.dispatchMouseEvent',type=event,x=x,y=y,button='left',clickCount=1)

    # Include one completed tower with a visible archer in the transition check.
    assert c.evaluate("__cw.build(0,'archer')==='archer0'")
    c.evaluate('__cw.G.paused=true')
    checked = []
    for level in (1,2,3):
        # Each board starts with an independent hero; neither orders nor health survive a transition.
        c.evaluate("window.prevHero=__cw.G.hero;prevHero.hp=17;__cw.UI.heroSelected=prevHero;void 0")
        click_control('battle-settings-button')
        assert c.evaluate("__cw.G.paused && document.getElementById('battle-settings').open")
        click_control('settings-tab-tests')
        click_control('settings-test-win')
        assert c.evaluate("__cw.G.phase==='play' && __cw.G.paused")
        click_control('settings-accept-win')
        assert c.evaluate("__cw.G.phase==='clear' && !__cw.G.paused && !document.getElementById('battle-settings').open")
        if level==1:
            assert c.evaluate('baseline.fogOutCheck()')
        assert c.evaluate("""(()=>{const {G,step}=__cw;for(let i=0;i<2400 && G.phase!=='play';i++) step(1/30);
          return G.phase==='play' && G.level===%d})()""" % level)
        assert c.evaluate("""(() => {const {G,UI,heroFloor}=__cw,h=G.hero,b=G.B;
          return h && h!==prevHero && h.hp===h.maxHp && !h.order && !UI.heroSelected &&
            Math.hypot(h.x-b.gate.x,h.z-b.gate.z)<6 && Number.isFinite(heroFloor(b,h.x,h.z,h.rad));})()""")
        assert c.evaluate('!__cw.G.gateSupport && __cw.G.maxLives!==9999')
        if level==1:
            lake=c.evaluate("""(()=>{const b=__cw.G.B, d=b.seaSdfAt;
              return {map:b.custom.id, biome:b.bio.key, routes:b.routes.length, bridges:b.bridges.length,
                lakeCenter:d(0,0), shores:b.custom.seas[0].polygon.every(([x,z])=>b.playSdfAt(x,z)<-3),
                dryRoutes:b.routes.every(r=>r.px.every((x,i)=>d(x,r.pz[i])>2)),
                dryPads:b.pads.every(p=>d(p.x,p.z)>1.6)};})()""")
            assert (lake['map'],lake['biome'],lake['routes'],lake['bridges'])==('crescent_oasis','dunes',2,1),lake
            assert lake['lakeCenter']<-2 and lake['shores'] and lake['dryRoutes'] and lake['dryPads'],lake
            c.evaluate("for(let i=0;i<60;i++) __cw.step(1/30); __cw.tick(1/30,true)")
            assert c.evaluate("__cw.G.k===1 && !__cw.R.renderer.getContext().isContextLost() && !localStorage.getItem('cinderwatch.best')")
            checked.append(lake)
            if screenshot:
                import base64
                screenshot.write_bytes(base64.b64decode(c.call('Page.captureScreenshot',format='png')['data']))
        elif level==2:
            assert c.evaluate('__cw.G.gold===560')
            vale=c.evaluate("""(()=>{const b=__cw.G.B, m=b.custom, d=b.seaSdfAt;
              const area=p=>Math.abs(p.reduce((s,[x,z],i)=>{const [u,v]=p[(i+1)%p.length];return s+x*v-z*u},0))/2;
              const benchmark=__cw.CUSTOM_MAPS.find(m=>m.id==='bench20');
              const prop=k=>m.props.find(p=>p.kind===k), entry=prop('valeGate'), island=prop('valeIsleBeacon');
              const bridge=b.bridges[0], passes=(r,p)=>r.px.some((x,i)=>Math.hypot(x-p.x,r.pz[i]-p.z)<.6);
              const exit=b.roadSegs.find(r=>r.id==='valley_exit'), fork={x:exit.px[0],z:exit.pz[0]},
                end={x:exit.px.at(-1),z:exit.pz.at(-1)}, dx=end.x-fork.x, dz=end.z-fork.z;
              let wet=0,total=0; for(let z=-b.bh+.5;z<b.bh;z++) for(let x=-b.bh+.5;x<b.bh;x++) {
                if(b.playSdfAt(x,z)<0){total++;if(d(x,z)<0)wet++;}}
              return {map:m.id, bh:b.bh, area:area(m.playablePolygon), benchmarkArea:area(benchmark.playablePolygon),
                lakeFraction:wet/total, openLake:d(b.bh,70)<0 && d(0,b.bh)<0, island:d(island.x,island.z)<-5,
                inlets:new Set(b.routes.map(r=>r.caveId)).size, bridges:b.bridges.length,
                pass:b.gates.length===1 && b.routes.every(r=>r.gate===b.gates[0] && passes(r,entry) && passes(r,bridge)),
                civilExit:passes(b.roadSegs[0],fork) && fork.z>bridge.z && dx-dz<0 && dx+dz>0 &&
                  b.playSdfAt(end.x,end.z)>b.fogEnd && !m.routes.some(r=>r.via.includes(exit.id)) &&
                  exit.px.every((x,i)=>d(x,exit.pz[i])>2 && b.dStrAt(x,exit.pz[i])>2),
                bands:b.landscapeCounts, planted:m.landscapeBands.every((band,i)=>b.landscapeCounts[i]>0 && b.landscapeCounts[i]<=band.count),
                realCrossing:b.dStrAt(bridge.x,bridge.z)<1 && d(...b.SP[b.SP.length-1])<0,
                openMouth:b.SP.every(([x,z],i)=>Math.abs(d(x,z))>2 || b.heightAt(x,z)<b.swl[i]-.08),
                dryRoutes:b.routes.every(r=>r.px.every((x,i)=>d(x,r.pz[i])>2)),
                dryPads:b.pads.every(p=>d(p.x,p.z)>2 && b.dStrAt(p.x,p.z)>2.5 && b.playSdfAt(p.x,p.z)<-1)};})()""")
            assert (vale['map'],vale['bh'],vale['inlets'],vale['bridges'])==('lakevale_pass',162,3,1),vale
            assert abs(vale['area']-vale['benchmarkArea'])<1 and .24<vale['lakeFraction']<.26,vale
            assert all(vale[k] for k in ('openLake','island','pass','civilExit','planted','realCrossing','openMouth','dryRoutes','dryPads')),vale
            checked.append(vale)
        else:
            assert c.evaluate('__cw.G.B.custom===null')  # not bench20
    return checked


@contextmanager
def chromium_page(temp, *, visible=False):
    import websocket
    chrome = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    flags = ['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
             '--user-data-dir='+temp,'--no-first-run','--no-default-browser-check','--mute-audio','about:blank']
    if visible:
        flags.remove('--headless=new')
        flags.remove('--mute-audio')
    proc = subprocess.Popen([chrome, *flags], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ws = None
    try:
        for _ in range(150):
            if proc.poll() is not None: raise RuntimeError('Browser exited: '+str(proc.returncode))
            try:
                port = (Path(temp)/'DevToolsActivePort').read_text().splitlines()[0]
                targets = json.load(urlopen('http://127.0.0.1:'+port+'/json/list', timeout=1))
                url = next(t['webSocketDebuggerUrl'] for t in targets if t['type']=='page'); break
            except (OSError, IndexError, StopIteration): time.sleep(.1)
        else: raise RuntimeError('Browser startup timed out')
        ws = websocket.create_connection(url, timeout=240, suppress_origin=True)
        yield CDP(ws)
    finally:
        if ws:
            try: ws.send(json.dumps({'id':999999,'method':'Browser.close'}));ws.close(timeout=1)
            except Exception: pass
        try: proc.wait(timeout=12)
        except subprocess.TimeoutExpired: proc.terminate();proc.wait(timeout=10)


def run(args, output, html):
    with browser_profile() as temp:
        with chromium_page(temp) as c:
            output['browser'] = c.call('Browser.getVersion')['product']
            c.call('Emulation.setDeviceMetricsOverride', width=1280,height=720,deviceScaleFactor=1,mobile=False)
            if args.campaign_check:
                checked=campaign_check(c,html,args.screenshot)
                save(args,{'browser':output['browser'],'runs':checked});print('Campaign check passed');return
            if args.chunk_check:
                samples=json.loads((HERE/'world-chunks.json').read_text(encoding='utf8'))['runs']
                prior=next(r['geometry'] for r in samples if r['map']=='bench20')
                for key,board,loader in [('stonebound_forest',0,'sync'),('bench20',0,'batched'),('random',1,'sync')]:
                    c.call('Page.navigate',url='about:blank')
                    c.call('Page.navigate',url=html.as_uri()+f'#batch=1&manual=1&seed=4&map={key}&board={board}&loader={loader}')
                    end=time.monotonic()+90
                    while not c.evaluate('Boolean(window.__cw)'):
                        if time.monotonic()>end: raise RuntimeError('Grid check load timed out: '+key)
                        time.sleep(.1)
                    row=c.evaluate('baseline.chunkCheck()')
                    assert row['map']==key and row['mirrored']==bool(board) and row['size']==16
                    if key=='bench20':
                        # Repartitioning changes mesh-local coordinates and vertex traversal order, not world content.
                        for field in ('vertices','routes','pads','occlusionHash'):
                            assert row['geometry'][field]==prior[field],field
                    output['runs'].append(row);save(args,output);print(key,row['side'],row['chunks'],flush=True)
                return
            if args.build_ab:
                reference = None
                for rep in range(args.repeat):
                    modes = args.load_modes if rep%2==0 else reversed(args.load_modes)
                    for mode in modes:
                        c.call('Page.navigate',url='about:blank')
                        c.call('Page.navigate',url=html.as_uri()+'#batch=1&manual=1&noscale=1&seed=4&map=bench20&loader='+mode)
                        end=time.monotonic()+90
                        while not c.evaluate('Boolean(window.__cw)'):
                            if time.monotonic()>end: raise RuntimeError('Build timed out')
                            time.sleep(.1)
                        row=c.evaluate('baseline.info()'); check=c.evaluate('baseline.geometryCheck()')
                        assert row['map']=='bench20' and row['load']['mode']==mode and not row['webglLost']
                        if reference is not None and check!=reference: raise RuntimeError('Different map geometry!')
                        reference=check
                        row.update(rep=rep+1, geometry=check);output['runs'].append(row);save(args,output)
                        print(mode,row['load'],check,flush=True)
                return
            if args.guard_check:
                # Counterfactual in a temporary document only: remove friendly/friendly
                # separation, retain guard/monster collision, targeting, shelling and reinforcements.
                src=html.read_text(encoding='utf8'); needle='const b = U[j]; if (b.dead) continue;'
                assert src.count(needle)==1
                other=html.with_name('no-friendly-push.html')
                other.write_text(src.replace(needle,needle+' if (a.isMan && b.isMan) continue;'),encoding='utf8')
                for doc,label in [(html,'normal'),(other,'noFriendlyPush')]:
                    for speed in (1,3):
                        c.call('Page.navigate',url='about:blank')
                        c.call('Page.navigate',url=doc.as_uri()+'#batch=1&manual=1&noscale=1&seed=4&map=bench20')
                        end=time.monotonic()+90
                        while not c.evaluate('Boolean(window.__cw && window.baseline)'):
                            if time.monotonic()>end: raise RuntimeError('Guard check load timed out')
                            time.sleep(.1)
                        row=c.evaluate('baseline.guardCheck(%d,%d,%d)'%(speed,args.frames,args.warmup))
                        row.update(variant=label);output['runs'].append(row);save(args,output)
                        print(label,speed,'stalled',row['stalledUnits'],'last',row['snapshots'][-1],flush=True)
                return
            if args.combat_ab:
                cases=[('dense',1),('combat',1),('dense',3),('combat',3)]
                for rep in range(args.repeat):
                    # Each case starts in a fresh document. Reverse order on even rounds.
                    for mode,speed in (cases if rep%2==0 else reversed(cases)):
                        c.call('Page.navigate',url='about:blank')
                        c.call('Page.navigate',url=html.as_uri()+'#batch=1&manual=1&noscale=1&seed=4&map=bench20')
                        end=time.monotonic()+90
                        while not c.evaluate('Boolean(window.__cw && window.baseline)'):
                            if time.monotonic()>end: raise RuntimeError('Combat map load timed out')
                            time.sleep(.1)
                        row=c.evaluate('baseline.info()');assert row['map']=='bench20'
                        result=c.evaluate('baseline.run(%s,%d,%d,%d)'%(json.dumps(mode),speed,args.frames,args.warmup))
                        row.update(rep=rep+1,cases=[result]);output['runs'].append(row);save(args,output)
                        print(rep+1,mode,speed,'interval',result['interval'],'step',result['step'],'slow',result['slowOver25'],'visible',result['minVisible'],result.get('events'),flush=True)
                return
            if args.population_smoke:
                c.call('Page.navigate',url=html.as_uri())
                end=time.monotonic()+90
                while not c.evaluate("window.__cw && !document.querySelector('#bench-panel').hidden"):
                    if time.monotonic()>end: raise RuntimeError('Panel load timed out')
                    time.sleep(.15)
                for total,speed in [(500,1),(1000,3)]:
                    # Run the normal UI's 600-frame dense preset; compare the reported minimum, not just the spawn count.
                    c.evaluate(f"""(()=>{{const pick=(id,v)=>{{const e=document.querySelector('#bench-'+id);e.value=v;e.dispatchEvent(new Event('change'));}};
                      pick('case','dense:{speed}');pick('population','{total}');document.querySelector('#bench-start').click();}})()""")
                    end=time.monotonic()+300
                    while c.evaluate("document.querySelector('#bench-start').disabled"):
                        if time.monotonic()>end: raise RuntimeError('Population test timed out')
                        time.sleep(.4)
                    text=c.evaluate("document.querySelector('#bench-result').textContent")
                    assert f'最少同屏 {total} 人' in text and f'{total*3//5} 敌军 / {total*2//5} 友军' in text,text
                    combat=c.evaluate(f'baseline.run("combat",{speed},120,24,{total})')
                    assert combat['population']['total']==total and combat['offscreenFrames']==0
                    print('population passed:',total,speed,'combat min visible',combat['minVisible'],flush=True)
                return
            if args.ui_smoke:
                c.call('Page.navigate', url=html.as_uri())
                def wait_for(expr, seconds=60):
                    end=time.monotonic()+seconds
                    while time.monotonic()<end:
                        if c.evaluate(expr): return
                        time.sleep(.15)
                    raise RuntimeError('UI timeout: '+expr)
                def mouse(kind, xy, button='none', buttons=0):
                    c.call('Input.dispatchMouseEvent', type=kind, x=xy[0], y=xy[1], button=button,
                           buttons=buttons, clickCount=int(kind in ('mousePressed','mouseReleased')))

                def click_control(selector):
                    # Trusted input at the hit-tested element, not DOM .click() (which skips pointerdown).
                    xy=c.evaluate("(()=>{const r=document.querySelector(%s).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()" % json.dumps(selector))
                    mouse('mouseMoved',xy);mouse('mousePressed',xy,'left',1);mouse('mouseReleased',xy,'left')
                    return xy

                def key(name, vk):
                    for event in ('rawKeyDown','keyUp'):
                        c.call('Input.dispatchKeyEvent', type=event,key=name,code=name,windowsVirtualKeyCode=vk)

                def select_next(selector):
                    click_control(selector)
                    assert c.evaluate("document.querySelector(%s).matches(':open')" % json.dumps(selector)), 'Native select did not open: '+selector
                    # Close the native OS popup; choose via the focused control's native keyboard handler.
                    key('Escape',27); key('ArrowDown',40);key('Enter',13)

                wait_for("window.__cw && !document.querySelector('#bench-panel').hidden")
                assert c.evaluate("baseline.info().map === 'bench20' && document.querySelector('#bench-case').value === 'combat:1'")
                still="[__cw.CAM.mx,__cw.CAM.mz]"
                released="__cw.UI.ptrs.size===0 && !__cw.UI.gest && !__cw.UI.press"
                for attempt in range(2):  # Exercise both Start and Retest.
                    click_control('#bench-start')
                    assert c.evaluate("document.querySelector('#bench-start').disabled")
                    wait_for("!document.querySelector('#bench-start').disabled")
                    assert c.evaluate("!document.querySelector('#bench-save').disabled"), c.evaluate("document.getElementById('bench-result').textContent")
                    before=c.evaluate(still);mouse('mouseMoved',(460,430));mouse('mouseMoved',(560,420))
                    assert c.evaluate(released) and before==c.evaluate(still), 'Hover after panel click dragged the map'
                assert c.evaluate("document.getElementById('bench-result').textContent.includes('阵亡（敌/友）') && __cw.G.towers.length===4")
                print(c.evaluate("document.getElementById('bench-result').textContent"),flush=True)
                if args.screenshot:
                    import base64
                    shot=c.call('Page.captureScreenshot',format='png')
                    args.screenshot.write_bytes(base64.b64decode(shot['data']))
                click_control('#bench-load-ops summary')
                assert c.evaluate("document.querySelector('#bench-load-ops').open && document.querySelector('#bench-load-ops pre').textContent.includes(' ms')")
                click_control('#bench-load-ops summary')
                # Drag genuinely works on canvas and releases even over the panel.
                before=c.evaluate(still);mouse('mousePressed',(400,410),'right',2);mouse('mouseMoved',(480,440),buttons=2)
                assert c.evaluate("__cw.UI.gest?.mode==='pan'") and c.evaluate(still)!=before
                mouse('mouseReleased',(1100,100),'right');assert c.evaluate(released)
                select_next('#bench-case');wait_for("document.querySelector('#bench-case').value==='combat:3'")
                select_next('#bench-case');wait_for("document.querySelector('#bench-case').value==='dense:1'")
                click_control('#bench-start');wait_for("!document.querySelector('#bench-start').disabled")
                assert c.evaluate("!document.querySelector('#bench-save').disabled && __cw.G.towers.length===0 && document.getElementById('bench-result').textContent.includes('最少同屏 200 人')")
                select_next('#bench-map');wait_for("window.__cw && baseline.info().map === 'stonebound_forest' && !document.querySelector('#bench-panel').hidden")
                select_next('#bench-loader');wait_for("window.__cw && baseline.info().load.mode==='tuned' && !document.querySelector('#bench-panel').hidden")
                assert c.evaluate("document.querySelector('#bench-load-compare').textContent.includes('原分批：') && document.querySelector('#bench-load-compare').textContent.includes('细分批：')")
                print('UI smoke passed', flush=True)
                return
            for rep in range(args.repeat):
                for key in args.maps:
                    # New document even for consecutive repetitions of the same map.
                    c.call('Page.navigate', url='about:blank'); c.call('Page.navigate',url=html.as_uri()+'#batch=1&manual=1&noscale=1&seed=4&map='+key)
                    for _ in range(100):
                        if c.evaluate('Boolean(window.__cw && window.baseline)'): break
                        time.sleep(.1)
                    else: raise RuntimeError('Game did not boot: '+str(c.evaluate('document.body.innerText.slice(0,400)')))
                    row=c.evaluate('baseline.info()'); row.update(rep=rep+1, cases=[], postBuildHeap=c.call('Runtime.getHeapUsage')); output['runs'].append(row)
                    print('map:',row,flush=True); save(args,output)
                    for mode,speed in [('local',1),('overview',1),('spread',1),('dense',1),('dense',3)]:
                        r=c.evaluate('baseline.run(%s,%d,%d,%d)'%(json.dumps(mode),speed,args.frames,args.warmup)); row['cases'].append(r)
                        print(mode,speed,'interval',r['interval'],'step',r['step'],'triangles',r['triangles']['p50'],flush=True);save(args,output)


def save(args,data):
    args.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n', encoding='utf8')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--maps',nargs='+',choices=['stonebound_forest','bench20'],default=['stonebound_forest','bench20'])
    p.add_argument('--frames',type=int,default=120);p.add_argument('--warmup',type=int,default=24);p.add_argument('--repeat',type=int,default=1)
    p.add_argument('--output',type=Path,default=HERE/'latest.json');p.add_argument('--build-only',type=Path,metavar='HTML')
    p.add_argument('--load-modes',nargs='+',choices=['sync','batched','tuned'],default=['batched','tuned'])
    p.add_argument('--campaign-check',action='store_true',help='click through the campaign and validate the authored lakes')
    p.add_argument('--chunk-check',action='store_true',help='validate world-aligned terrain grids and edge ownership')
    p.add_argument('--guard-check',action='store_true',help='compare guard behavior with/without ally separation in temporary pages')
    p.add_argument('--combat-ab',action='store_true',help='compare dense control vs tower/casualty combat on bench20, at 1x and 3x')
    p.add_argument('--build-ab',action='store_true',help='compare selected first-load modes')
    p.add_argument('--screenshot',type=Path,help='save the UI smoke scene or the campaign check oasis')
    p.add_argument('--population-smoke',action='store_true',help='exercise the 500/1000-unit presets in Chromium')
    p.add_argument('--ui-smoke',action='store_true',help='check the no-argument staff workflow in Chromium')
    args=p.parse_args()
    if args.build_only:
        page(args.build_only);sys.exit()
    if min(args.frames,args.warmup,args.repeat)<1:p.error('sample counts must be positive')
    data={'viewport':[1280,720],'seed':4,'dt':1/60,'warmup':args.warmup,'frames':args.frames,'runs':[]}
    with tempfile.TemporaryDirectory(prefix='cw-bench-page-') as tmp:
        html=Path(tmp)/'bench.html';page(html)
        try: run(args,data,html)
        except Exception as e: data['error']=str(e);save(args,data);raise
