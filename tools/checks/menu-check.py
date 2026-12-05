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


def run(client, screenshot=None):
    url = (ROOT / 'index.html').as_uri()
    client.call('Page.enable')
    client.call('Emulation.setDeviceMetricsOverride', width=1200, height=680, deviceScaleFactor=1, mobile=False)
    client.call('Page.addScriptToEvaluateOnNewDocument', source="""
      const by = id => document.getElementById(id);
      window.entryWarnings = []; const warn = console.warn; console.warn = (...args) => { entryWarnings.push(args.map(String).join(" ")); warn(...args); };
      window.entryErrors = []; window.webglCalls = [];
      addEventListener('error', e => entryErrors.push(e.message));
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
    client.evaluate("by('menu-quit').click()")
    assert client.evaluate("!by('menu-exit').hidden && by('menu-title').hidden")
    client.evaluate("by('menu-exit-back').click(); by('menu-settings').click()")
    assert client.evaluate("by('battle-settings').open && by('settings-tab-battle').hidden && by('settings-tab-tests').hidden && !window.__cw")
    assert client.evaluate("""(() => {
      by('settings-tab-prefs').dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowLeft', bubbles:true}));
      return document.activeElement.id === 'settings-tab-controls';
    })()""")
    client.evaluate("""const pan = by('settings-pan'); pan.value = '135';
      pan.dispatchEvent(new Event('input')); pan.dispatchEvent(new Event('change'));
      by('settings-return').click(); by('menu-start').click();""")
    assert client.evaluate("""!by('menu-heroes').hidden && by('hero-name').textContent.length > 5 &&
      by('hero-health').textContent === '420' && by('hero-portrait').src.startsWith('data:') &&
      by('hero-options').querySelector('button').getAttribute('aria-pressed') === 'true'""")
    client.evaluate("""window.entryStates = [];
      new MutationObserver(() => entryStates.push({menu:!by('main-menu').hidden,
        loading:!by('load').hidden, progress:by('load-progress').value,
        fog:!by('entry-fog').hidden, renderer:webglCalls.includes('gl')}))
        .observe(document.body, {subtree:true, attributes:true, attributeFilter:['hidden', 'value']});
      by('hero-deploy').click(); by('hero-deploy').click();""")
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("""entryStates.some(s => s.menu && s.fog && s.renderer) &&
      entryStates.some(s => !s.menu && s.loading && s.progress === 4 && s.fog && s.renderer) &&
      webglCalls.filter(id => id === 'gl').length === 1 && !by('entry-fog').querySelector('canvas')""")
    assert client.evaluate("closingTimes.size >= 1 && !by('main-menu').hasAttribute('data-live') && __cw.G.B.custom.id === 'stonebound_forest' && __cw.G.slain === 0")
    assert client.evaluate('revealTimes.size >= 2'), client.evaluate('[...revealTimes]')
    assert client.evaluate('entryStart.time > 0 && entryStart.wave === 0 && entryStart.countdown === .9')
    assert client.evaluate("__cw.G.hero?.def.id === 'hero-beacon-warden' && __cw.G.hero.def.id === __cw.G.heroId")
    assert client.evaluate("__cw.LT.beacon.visible && __cw.LT.towers.every(l => l.visible) && __cw.FX.decals.mesh.visible && __cw.CAM.zoom < 1.5")
    client.evaluate("__cw.G.paused = true; by('battle-settings-button').click()")
    assert client.evaluate("""by('battle-settings').open && !by('settings-tab-battle').hidden &&
      !by('settings-tab-tests').hidden && by('settings-pan').value === '135'""")
    assert client.evaluate("by('settings-return').click(); __cw.G.paused")
    errors = client.evaluate('entryErrors')
    assert not errors, errors

    client.call('Page.navigate', url='about:blank')
    client.call('Page.navigate', url=url + '#manual=1&map=random&seed=4')
    wait(client, 'Boolean(window.__cw)')
    assert client.evaluate("by('main-menu').hidden && webglCalls.length === 1 && __cw.G.t === 0")
    assert client.evaluate("__cw.tick(.033, true); __cw.G.t === .033 && !entryErrors.length")
    check_focus_mask(client)

    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setDeviceMetricsOverride', width=375, height=640, deviceScaleFactor=2, mobile=True)
    client.call('Emulation.setEmulatedMedia', features=[{'name':'prefers-reduced-motion', 'value':'reduce'}])
    client.call('Page.navigate', url=url + '#lang=en')
    wait(client, "by('menu-start')?.textContent === 'Start Game' && !by('main-menu').hidden")
    assert client.evaluate("!webglCalls.length && !by('main-menu').hasAttribute('data-live')")
    client.evaluate("by('menu-start').click()")
    assert client.evaluate("""by('hero-name').textContent.startsWith('Rowan') &&
      by('main-menu').scrollWidth === by('main-menu').clientWidth &&
      by('hero-deploy').getBoundingClientRect().width > 44""")
    client.evaluate("by('hero-deploy').click()")
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("webglCalls.length === 1 && webglCalls[0] === 'gl' && !entryErrors.length")

    # Deploy while the generator is still pending: do not finish or briefly show that scene.
    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setEmulatedMedia', features=[])
    client.call('Page.addScriptToEvaluateOnNewDocument', source="""
      if (location.hash.includes('quick')) requestAnimationFrame(function quick() {
        if (!webglCalls.includes('gl')) { requestAnimationFrame(quick); return; }
        window.blackBeforeDeploy = getComputedStyle(by('main-menu'), '::before').backgroundColor === 'rgb(0, 0, 0)' &&
          getComputedStyle(by('main-menu'), '::before').opacity === '1';
        by('menu-start').click(); by('hero-deploy').click();
      });
    """)
    client.call('Page.navigate', url=url + '#quick=1')
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("webglCalls.filter(id => id === 'gl').length === 1 && blackBeforeDeploy && !menuTimes.size && !entryErrors.length")

    client.call('Page.navigate', url=(ROOT / 'tools/benchmark/play.html').as_uri() + '#map=stonebound_forest')
    wait(client, "window.__cw && !by('bench-panel').hidden")
    assert client.evaluate("__cw.G.t === 1/60 && !revealTimes.size && !entryErrors.length"), client.evaluate('[__cw.G.t, entryErrors]')  # One preview frame.


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--screenshot', type=Path, help='capture the live desktop title screen')
    args = parser.parse_args()
    with browser_profile() as profile, chromium_page(profile) as client:
        run(client, args.screenshot)
    print('Title flow, settings, fog handoff, direct startup and GPU focus mask passed')
