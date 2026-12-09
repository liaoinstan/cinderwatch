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
    folder = HERE.parents[1]/'src/content/effects'
    assert sorted(ids) == sorted(p.stem[5:] for p in folder.glob('prod_*.js'))
    frame = 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))'
    c.evaluate("document.querySelector('#parts').click()")
    all_ids = c.evaluate("Array.from(catalog.options,o=>o.value)")
    assert sorted(set(all_ids)-set(ids)) == sorted(p.stem for p in folder.glob('*.js') if not p.stem.startswith('prod_'))
    for id in all_ids:
        c.evaluate("catalog.value="+json.dumps(id)+"; catalog.dispatchEvent(new Event('change'));"+frame)
        assert not c.evaluate('errors.length'), (id,c.evaluate('errors'))
    c.evaluate("catalog.value='cast-flash'; document.querySelector('#parts').click()")
    assert c.evaluate("catalog.selectedIndex>=0 && !catalog.querySelector('[value=cast-flash]')")
    def drop(file, text):
        c.evaluate("((name,text)=>{const dt=new DataTransfer();dt.items.add(new File([text],name));"
                   "window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}));})("+json.dumps(file)+","+json.dumps(text)+");"+frame)
    # A product can use built-in parts or a separately imported part without changing the game catalog.
    product=(folder/'prod_storm-chain.js').read_text(encoding='utf8').replace("'storm-chain'", "'fixture-import'")
    drop('prod_fixture-import.js', product)
    assert c.evaluate("catalog.value==='fixture-import' && !errors.length && !document.querySelector('#status').textContent")
    custom=product.replace("'cast-flash'", "'fixture-flash'")
    drop('prod_fixture-import.js', custom)
    assert c.evaluate("document.querySelector('#status').textContent.includes('fixture-flash') && catalog.value==='fixture-import'")
    drop('fixture-flash.js',(folder/'cast-flash.js').read_text(encoding='utf8').replace("'cast-flash'", "'fixture-flash'"))
    assert c.evaluate("catalog.value==='fixture-flash' && document.querySelector('#parts').checked")
    drop('prod_fixture-import.js', custom)
    assert c.evaluate("catalog.value==='fixture-import' && !document.querySelector('#status').textContent")
    c.evaluate("document.querySelector('#replay').click();"+frame)
    assert not c.evaluate('errors.length'), c.evaluate('errors')
    print('Effect preview: all', len(ids), 'packaged recipes, local import and replay OK.')

if __name__ == '__main__':
    with browser_profile() as profile, chromium_page(profile) as client: check(client)
