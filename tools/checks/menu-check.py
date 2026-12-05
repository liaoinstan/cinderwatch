"""Verify the title flow, fog/first-frame handoff, and the direct test entry in Chrome."""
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
    diagnostic = client.evaluate("""({errors:entryErrors,
        phase:document.querySelector('#load-title')?.textContent,
        detail:document.querySelector('#load-detail')?.textContent})""")
    raise AssertionError(f'{expression}: {diagnostic}')


def run(client):
    url = (ROOT / 'index.html').as_uri()
    client.call('Page.enable')
    client.call('Emulation.setDeviceMetricsOverride', width=1200, height=680, deviceScaleFactor=1, mobile=False)
    client.call('Page.addScriptToEvaluateOnNewDocument', source="""
      const by = id => document.getElementById(id);
      window.entryErrors = []; window.webglCalls = [];
      addEventListener('error', e => entryErrors.push(e.message));
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        if (type.startsWith('webgl')) webglCalls.push(this.id || 'overlay');
        return getContext.call(this, type, ...args);
      };
      // Track the animation clock actually sent to the battlefield GPU during the reveal.
      const shaderTimes = new WeakSet();
      window.revealTimes = new Set();
      const gl = WebGL2RenderingContext.prototype;
      const getUniformLocation = gl.getUniformLocation;
      gl.getUniformLocation = function(program, name) {
        const location = getUniformLocation.call(this, program, name);
        if (location && this.canvas.id === 'gl' && name === 'uTime') shaderTimes.add(location);
        return location;
      };
      const uniform1f = gl.uniform1f;
      gl.uniform1f = function(location, value) {
        if (shaderTimes.has(location) && !by('entry-fog').hidden && by('load').hidden) revealTimes.add(value);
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
    assert client.evaluate("!window.__cw && !webglCalls.length && document.querySelector('.menu-beta').textContent === 'BETA'")
    client.evaluate("by('menu-quit').click()")
    assert client.evaluate("!by('menu-exit').hidden && by('menu-title').hidden")
    client.evaluate("by('menu-exit-back').click(); by('menu-settings').click()")
    assert client.evaluate("by('battle-settings').open && by('settings-tab-battle').hidden && by('settings-tab-tests').hidden && !webglCalls.length")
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
    assert client.evaluate("""entryStates.some(s => s.menu && s.fog && !s.renderer) &&
      entryStates.some(s => !s.menu && s.loading && s.progress === 4 && s.fog && s.renderer) &&
      webglCalls.filter(id => id === 'gl').length === 1 && !by('entry-fog').querySelector('canvas')""")
    assert client.evaluate('revealTimes.size >= 2'), client.evaluate('[...revealTimes]')
    assert client.evaluate('entryStart.time > 0 && entryStart.wave === 0 && entryStart.countdown === .9')
    assert client.evaluate("__cw.G.hero?.def.id === 'hero-beacon-warden' && __cw.G.hero.def.id === __cw.G.heroId")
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

    client.call('Page.navigate', url='about:blank')
    client.call('Emulation.setDeviceMetricsOverride', width=375, height=640, deviceScaleFactor=2, mobile=True)
    client.call('Emulation.setEmulatedMedia', features=[{'name':'prefers-reduced-motion', 'value':'reduce'}])
    client.call('Page.navigate', url=url + '#lang=en')
    wait(client, "by('menu-start')?.textContent === 'Start Game' && !by('main-menu').hidden")
    client.evaluate("by('menu-start').click()")
    assert client.evaluate("""by('hero-name').textContent.startsWith('Rowan') &&
      by('main-menu').scrollWidth === by('main-menu').clientWidth &&
      by('hero-deploy').getBoundingClientRect().width > 44""")
    client.evaluate("by('hero-deploy').click()")
    wait(client, "window.__cw && by('entry-fog').hidden")
    assert client.evaluate("webglCalls.length === 1 && webglCalls[0] === 'gl' && !entryErrors.length")

    client.call('Page.navigate', url=(ROOT / 'tools/benchmark/play.html').as_uri() + '#map=stonebound_forest')
    wait(client, "window.__cw && !by('bench-panel').hidden")
    assert client.evaluate("__cw.G.t === 1/60 && !revealTimes.size && !entryErrors.length"), client.evaluate('[__cw.G.t, entryErrors]')  # One preview frame.


if __name__ == '__main__':
    with browser_profile() as profile, chromium_page(profile) as client:
        run(client)
    print('Title flow, settings, fog handoff and direct startup passed')
