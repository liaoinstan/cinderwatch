"""Smoke-test every bundled effect and importing/replaying an individual recipe in Chromium."""
from pathlib import Path
import json
import sys
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'benchmark'))
from run import browser_profile, chromium_page


def check(c):
    c.call('Page.enable')
    c.call('Page.addScriptToEvaluateOnNewDocument', source="window.errors=[]; onerror=(m)=>errors.push(m); onunhandledrejection=e=>errors.push(String(e.reason));")
    c.call('Page.navigate', url=(HERE / 'index.html').as_uri())
    for _ in range(300):
        if c.evaluate("!!document.querySelector('#catalog')?.options.length"): break
        if c.evaluate('window.errors?.length'): raise RuntimeError(c.evaluate('errors'))
        time.sleep(.1)
    ids = c.evaluate("Array.from(document.querySelector('#catalog').options,o=>o.value)")
    assert sorted(ids) == sorted(p.stem for p in (HERE.parents[1]/'src/content/effects').glob('*.js'))
    frame = 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))'
    for id in ids:
        c.evaluate("catalog.value="+json.dumps(id)+"; catalog.dispatchEvent(new Event('change'));"+frame)
        assert not c.evaluate('errors.length'), (id,c.evaluate('errors'))
    # Drag a single definition with a new ID not in the package; its closure must reach engine helpers.
    text=(HERE.parents[1]/'src/content/effects/level-up.js').read_text(encoding='utf8').replace("'level-up'", "'fixture-import'")
    c.evaluate("const dt=new DataTransfer();dt.items.add(new File(["+json.dumps(text)+"],'fixture.js'));window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));"+frame)
    assert c.evaluate("catalog.value==='fixture-import' && !errors.length && !document.querySelector('#status').textContent")
    c.evaluate("document.querySelector('#replay').click();"+frame)
    assert not c.evaluate('errors.length'), c.evaluate('errors')
    print('Effect preview: all', len(ids), 'packaged recipes, local import and replay OK.')

if __name__ == '__main__':
    with browser_profile() as profile, chromium_page(profile) as client: check(client)
