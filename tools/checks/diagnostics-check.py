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
            c.call('Page.navigate', url=page)
            wait(c, 'window.CWDiag && !document.getElementById("main-menu").hidden')
            c.evaluate("document.getElementById('menu-start').click();document.getElementById('hero-deploy').click()")
            wait(c, '!!window.__cw')
            assert c.evaluate("CWDiag.report().current.events.some(e=>e[1]==='first-render.ok') && !CWDiag.report().current.events.some(e=>e[1].includes('context-lost'))")
            old = c.evaluate('CWDiag.report().current.session')
            c.evaluate("window.ext=__cw.R.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext();void 0")
            wait(c, "CWDiag.lastSaved.events.some(e=>e[1]==='main-canvas.context-lost')")
            c.evaluate('setTimeout(()=>ext.restoreContext(),150);void 0')
            wait(c, f'window.CWDiag && CWDiag.report().current.session!=={json.dumps(old)} && !document.getElementById("main-menu").hidden')
            c.evaluate("document.querySelector('#main-menu [data-diag-export]').click()")
            end = time.monotonic()+10
            while not list(Path(downloads).glob('*.json')) and time.monotonic()<end: time.sleep(.05)
            report = json.loads(next(Path(downloads).glob('*.json')).read_text('utf8'))
            assert report['previous']['session'] == old and report['previous']['status'] == 'webgl-reload'
            assert not report['previousUnconfirmedEnd'] and report['previous']['firstError'] is None
            assert report['previous']['state']['board']['map'] == 'stonebound_forest'
            print('WebGL reload and JSON export passed', flush=True)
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
            c.call('Page.navigate', url='about:blank'); c.call('Page.navigate',url=page+'#map=stonebound_forest')
            wait(c,'!!window.__cw'); c.evaluate("window.ext=__cw.R.renderer.getContext().getExtension('WEBGL_lose_context');ext.loseContext();void 0")
            wait(c,"CWDiag.lastSaved.events.some(e=>e[1]==='main-canvas.context-lost')")
            c.evaluate('setTimeout(()=>ext.restoreContext(),150);void 0')
            wait(c,"CWDiag.report().current.status==='awaiting-manual-reload'")
            assert c.evaluate("__cw.G.paused && !document.querySelector('#diag-reload').hidden")
            # Malformed game script cannot register any UI; the independent shell still captures its source line.
            broken = Path(downloads)/'broken.html'
            text = (ROOT/'index.html').read_text('utf8'); needle='function applyCamera()'; assert text.count(needle)==1
            broken.write_text(text.replace(needle,'function ?applyCamera()'), 'utf8')
            c.call('Page.navigate', url=broken.as_uri())
            wait(c, "window.CWDiag?.report().current.fatalError?.where==='window.error'")
            assert c.evaluate("CWDiag.report().current.fatalError.loc.startsWith('src/main.js:') && !document.querySelector('#diag-failure').hidden && !window.__cw")
    print('Passed: menu deployment, real WebGL loss/restore/reload, JSON download, source lines, fatal frame stop, isolated renderer crash, external journal, and storage denial.')


if __name__ == '__main__': check()
