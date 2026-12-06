"""Exercise the two reported symptoms in a disposable Chrome profile, never the user's tabs."""
import io
import json
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/benchmark'))
from run import browser_profile, chromium_page
from watch import observe


def wait(c, expression):
    end = time.monotonic() + 90
    while time.monotonic() < end:
        if c.evaluate(expression): return
        time.sleep(.08)
    raise AssertionError((expression, c.evaluate("({hash:location.hash, title:document.title, load:document.querySelector('#load-detail')?.textContent, diag:window.CWDiag?.report().current})")))


def check():
    page = (ROOT / 'index.html').as_uri()
    with browser_profile() as profile, tempfile.TemporaryDirectory() as downloads:
        stream = io.StringIO()
        with chromium_page(profile) as c:
            observe(c, stream)
            c.call('Browser.setDownloadBehavior', behavior='allow', downloadPath=downloads)
            # Model transient creation denial, including the non-bubbling browser reason. The retry uses real GL.
            hook=c.call('Page.addScriptToEvaluateOnNewDocument',source="""window.deny=true;const ctx=HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext=function(kind,...opts){if(window.deny && this.id==='gl' && kind==='webgl2'){
                this.dispatchEvent(new WebGLContextEvent('webglcontextcreationerror',{statusMessage:'test: temporarily unavailable'}));return null;
              }return ctx.call(this,kind,...opts)};""")
            c.call('Page.navigate', url=page)
            wait(c, "document.querySelector('#main-menu')?.hasAttribute('data-fallback')")
            assert c.evaluate("getComputedStyle(document.querySelector('#main-menu'),'::before').backgroundImage!=='none' && CWDiag.lastSaved.events.some(e=>e[1]==='main-canvas.context-creation-error' && e[2].includes('temporarily'))")
            c.evaluate("window.deny=false;document.getElementById('menu-graphics-retry').click()")
            wait(c,"document.querySelector('#main-menu').hasAttribute('data-live') && !document.querySelector('#main-menu').hasAttribute('data-fallback')")
            c.call('Page.removeScriptToEvaluateOnNewDocument',identifier=hook['identifier'])
            c.evaluate("document.getElementById('menu-start').click();const choice=document.getElementById('hero-choice');choice.value='hero-storm-caller';choice.onchange();document.getElementById('hero-deploy').click()")
            wait(c, '!!window.__cw')
            assert c.evaluate("CWDiag.report().current.events.some(e=>e[1]==='first-render.ok') && !CWDiag.report().current.events.some(e=>e[1]==='main-canvas.context-lost')")
            old = c.evaluate('CWDiag.report().current.session')
            wait(c, '__cw.G.k===1')
            lights = """(()=>{let points=0,shadows=0;__cw.R.scene.traverseVisible(o=>{
              if(o.isPointLight)points++; if(o.isLight && o.castShadow)shadows++;
            });return [points,shadows,CWDiag.report().current.state.compatibilityLights]})()"""
            assert c.evaluate(lights)==[25,5,False]
            c.evaluate("window.hero=__cw.G.hero;window.board=__cw.G.B;window.ext=__cw.R.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext();void 0")
            wait(c, "CWDiag.lastSaved.status==='graphics-interrupted' && document.getElementById('graphics-recovery').open")
            t=c.evaluate('__cw.G.t'); time.sleep(.3); assert c.evaluate('__cw.G.t')==t
            c.evaluate("document.querySelector('#graphics-recovery [data-diag-export]').click()")
            c.evaluate('ext.restoreContext();void 0')
            wait(c, "CWDiag.lastSaved.events.some(e=>e[1]==='battle.graphics-resumed' || e[1]==='battle.graphics-recovery-failed')")
            assert c.evaluate("CWDiag.lastSaved.events.at(-1)[1]==='battle.graphics-resumed'"), c.evaluate('CWDiag.report().current')
            wait(c, f'__cw.G.t>{t} && !__cw.G.paused && !document.querySelector("#graphics-recovery").open')
            assert c.evaluate(f'hero===__cw.G.hero && board===__cw.G.B && __cw.G.k===1 && CWDiag.report().current.session==={json.dumps(old)}')
            assert c.evaluate(lights)==[10,1,True]
            # The postprocessing target must contain an actual nonuniform scene, not just a successful GL call.
            assert c.evaluate('''(()=>{const {renderer,rt}=__cw.R,t=rt.final,w=t.width,px=new Uint8Array(w*4);
              renderer.readRenderTargetPixels(t,0,Math.floor(t.height/2),w,1,px);
              const colors=new Set();for(let i=0;i<px.length;i+=4)colors.add(px[i]*65536+px[i+1]*256+px[i+2]);return colors.size>8;})()''')
            end = time.monotonic()+10
            while not list(Path(downloads).glob('*.json')) and time.monotonic()<end: time.sleep(.05)
            report = json.loads(next(Path(downloads).glob('*.json')).read_text('utf8'))
            assert report['current']['session'] == old and report['current']['status'] == 'graphics-interrupted'
            assert report['current']['state']['board']['map'] == 'stonebound_forest'
            print('Static fallback + retry, live battle restore and JSON export passed', flush=True)
            # Chromium may report a hidden document after pagehide(false). Keep the stronger evidence.
            c.evaluate("""dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));
              document.dispatchEvent(new Event('visibilitychange'))""")
            assert c.evaluate("CWDiag.lastSaved.status==='page-left'")
            c.call('Page.navigate', url='about:blank')
            c.call('Page.navigate', url=page+'#play=1&map=stonebound_forest&seed=41'); wait(c, '!!window.__cw')
            c.evaluate("__cw.UI.draw=()=>__cw.build(-1,'archer');void 0")
            wait(c, "CWDiag.report().current.status==='failed'")
            fatal = c.evaluate('CWDiag.report().current.fatalError')
            assert fatal['where'] == 'frame.hud' and 'src/main.js:' in fatal['stack'] and 'file:' not in fatal['stack'], fatal
            line = int(fatal['stack'].split('src/main.js:', 1)[1].split(':')[0]); assert 'G.B.pads[i]' in (ROOT/'src/main.js').read_text('utf8').splitlines()[line-1]
            t = c.evaluate('__cw.G.t'); time.sleep(.2); assert t == c.evaluate('__cw.G.t')
            assert c.evaluate("!document.querySelector('#diag-failure').hidden && CWDiag.report().current.state.board.seed===41")
            print('Fatal frame and mapping passed', flush=True)
            failed_session = c.evaluate('CWDiag.report().current.session')
            c.call('Page.reload'); wait(c, f'window.__cw && CWDiag.report().current.session !== {json.dumps(failed_session)}')
            old = c.evaluate('CWDiag.report().current.session')
            wait(c, "CWDiag.lastSaved?.events.some(e=>e[1]==='first-render.ok')")
            # Observe actual storage cadence and cost, not inferred FPS. Do not instrument the shipping frame loop.
            c.evaluate("""window.writes=[];const put=Storage.prototype.setItem;
              Storage.prototype.setItem=function(k,v){const t=performance.now();put.call(this,k,v);const ms=performance.now()-t;
                if(k.startsWith('cinderwatch.diag.v1.'))writes.push([new TextEncoder().encode(v).length,ms]);};void 0""")
            wait(c,"CWDiag.lastSaved?.timeline?.rows.length>=2 && writes.length>=2")
            saved=c.evaluate('CWDiag.lastSaved'); cols=saved['timeline']['columns']; rows=saved['timeline']['rows']
            assert 2<=len(rows)<=12 and all(len(row)==len(cols) for row in rows)
            assert rows[-1][0]>rows[-2][0] and rows[-1][cols.index('geometries')]>0 and saved['state']['actor'], saved
            print('Heartbeat bytes and sync Storage.setItem ms:',c.evaluate('writes.slice(-2)'),flush=True)
            # Force only this disposable renderer to terminate, not the browser or the OS.
            try: c.call('Page.crash')
            except RuntimeError as exc: assert 'Inspector.targetCrashed' in str(exc), exc
            else: raise AssertionError('Missing crash notification')
            entries = [json.loads(line) for line in stream.getvalue().splitlines()]
            assert any(row['event']=='Inspector.targetCrashed' and row['detail']['lastCheckpoint']['session']==old for row in entries)
            assert any(row['event']=='checkpoint' and row['detail']['session']==old for row in entries)
        with chromium_page(profile) as c:
            c.call('Page.enable')
            c.call('Page.navigate', url=page); wait(c, '!!window.CWDiag')
            prior = c.evaluate('CWDiag.report()'); assert prior['previous']['session']==old and prior['previousUnconfirmedEnd'], prior
            assert prior['previous']['timeline']['rows'][-1][0]>=rows[-1][0] and prior['previous']['wallMs']>=saved['wallMs']
            # Even reloading the reopened menu must not evict the last unfinished battle.
            menu_session=prior['current']['session']; c.call('Page.reload')
            wait(c,f'window.CWDiag && CWDiag.report().current.session!=={json.dumps(menu_session)}')
            assert c.evaluate('CWDiag.report().retained.session')==old
            # Denied persistent storage must not prevent startup or an in-memory report.
            c.call('Page.addScriptToEvaluateOnNewDocument', source="Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})")
            c.call('Page.reload'); wait(c, 'window.CWDiag && !CWDiag.report().persistent')
            wait(c, "!document.getElementById('main-menu').hidden")
            c.evaluate("for(let i=0;i<100;i++)CWDiag.mark('test',i);Promise.reject(Error('test rejection'));void 0")
            wait(c, "CWDiag.report().current.firstError?.where==='promise.unhandled'")
            assert c.evaluate("CWDiag.report().current.events.length===64 && !document.querySelector('#menu-title [data-diag-volatile]').hidden")
            c.call('Page.navigate', url='about:blank'); c.call('Page.navigate',url=page+'#map=stonebound_forest&seed=6664&safegraphics=1')
            wait(c,'!!window.__cw'); assert c.evaluate(lights)==[10,1,True]
            c.evaluate("document.querySelector('#battle-settings-button').click();window.ext=__cw.R.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext();void 0")
            wait(c,"CWDiag.lastSaved.status==='graphics-interrupted'"); frozen=c.evaluate('__cw.G.t')
            c.evaluate('setTimeout(()=>ext.restoreContext(),150);void 0')
            wait(c,"CWDiag.lastSaved.events.some(e=>e[1]==='battle.graphics-resumed')")
            assert c.evaluate(lights)==[10,1,True]
            time.sleep(.2); assert c.evaluate("document.querySelector('#battle-settings').open && __cw.G.paused && __cw.G.t")==frozen
            # A second loss, this time with a failed first draw, must stay paused and exportable, not reload.
            c.evaluate("window.ext=__cw.R.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext();void 0")
            wait(c,"CWDiag.lastSaved.status==='graphics-interrupted'")
            c.evaluate("__cw.R.renderer.getContext().readPixels=()=>{throw Error('probe denied')};setTimeout(()=>ext.restoreContext(),150);void 0")
            wait(c,"CWDiag.lastSaved.events.some(e=>e[1]==='battle.graphics-recovery-failed')")
            assert c.evaluate("__cw.G.paused && document.querySelector('#graphics-recovery').open && !CWDiag.report().persistent")
            # Malformed game script cannot register any UI; the independent shell still captures its source line.
            broken = Path(downloads)/'broken.html'
            text = (ROOT/'index.html').read_text('utf8'); needle='function applyCamera()'; assert text.count(needle)==1
            broken.write_text(text.replace(needle,'function ?applyCamera()'), 'utf8')
            c.call('Page.navigate', url=broken.as_uri())
            wait(c, "window.CWDiag?.report().current.fatalError?.where==='window.error'")
            assert c.evaluate("CWDiag.report().current.fatalError.loc.startsWith('src/main.js:') && !document.querySelector('#diag-failure').hidden && !window.__cw")
    print('Passed: menu deployment, in-place WebGL recovery and failure fallback, JSON download, source lines, fatal frame stop, isolated renderer crash, external journal, and storage denial.')


if __name__ == '__main__': check()
