"""Compare the two shipped file:// pages in Chromium (same dependencies as benchmark/run.py)."""
import json
from pathlib import Path
import sys
import time
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent / 'benchmark'))
from run import browser_profile, chromium_page

# Include vertex attributes (also colors/water), piece transforms, and route heights, not just counts.
SIGNATURE = '''b => {
  let mesh = 2166136261, route = 2166136261, vertices = 0;
  function hash(h, a) {
    const words = new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4);
    for (const w of words) h = Math.imul(h ^ w, 16777619); return h >>> 0;
  }
  b.group.updateMatrixWorld(true);
  b.group.traverse(o => { if (o.geometry) {
    vertices += o.geometry.attributes.position.count; mesh = hash(mesh, Float32Array.from(o.matrixWorld.elements));
    for (const a of Object.values(o.geometry.attributes)) mesh = hash(mesh, a.array);
  }});
  for (const r of b.routes) for (const a of [r.px, r.py, r.pz]) route = hash(route, a);
  return {id:b.custom.id, seed:b.seed, biome:b.bio.key, mesh, vertices, route,
    pads:b.pads.map(p=>[p.x,p.y,p.z,p.face]), bridges:b.bridges};
}'''


def wait(c, expr, check_status=True):
    end = time.monotonic() + 90
    while not c.evaluate(expr):
        error = c.evaluate("document.querySelector('output[data-state=error]')?.textContent")
        if (check_status and error) or time.monotonic() > end:
            raise AssertionError(error or ('Timed out: ' + expr))
        time.sleep(.1)


def drop(c, text):
    c.evaluate('''(text => {const dt = new DataTransfer(); dt.items.add(new File([text], 'edited.js'));
      window.dispatchEvent(new DragEvent('drop', {dataTransfer:dt}));})(%s)''' % json.dumps(text))


def disk_drop(c, path, x=20, y=20):
    # Browser-level drag with an actual OS file, including hit testing on the toolbar or canvas.
    for event in ('dragEnter', 'dragOver', 'drop'):
        c.call('Input.dispatchDragEvent', type=event, x=x, y=y,
               data=dict(items=[], files=[str(path)], dragOperationsMask=1))


def directory_check(c, folder, stage):
    # Only stand in for the OS picker: receive a real external directory handle from
    # trusted browser drag data, then exercise the actual file:// menu, scans and reads.
    source = stage.read_text(encoding='utf8')
    path = folder / '01-sample.js'
    path.write_text(source, encoding='utf8'); (folder / 'ignore.txt').touch()
    c.evaluate("""window.addEventListener('drop', e => {
      window.dirPromise=e.dataTransfer.items[0].getAsFileSystemHandle();
    }, {capture:true,once:true});""")
    disk_drop(c, folder)
    assert c.evaluate("""(async()=>{window.testDir=await Promise.race([dirPromise,
      new Promise(r=>setTimeout(()=>r(null),5000))]);return testDir?.kind})()""") == 'directory'
    c.evaluate("window.showDirectoryPicker=async opts=>{window.dirOpts=opts;window.picks=(window.picks||0)+1;return testDir}; document.querySelector('#local-maps').click()")
    listing = "Array.from(document.querySelectorAll('#entries button'),b=>b.textContent).join(',')"
    wait(c, listing+"==='01-sample.js'", check_status=False)
    c.evaluate("document.querySelector('#entries button').click()")
    wait(c, "document.querySelector('#status').dataset.state==='ready' && __mapPreview.board.custom.id==='crescent_oasis'")
    # Simulate an editor's atomic save. Reload must read the replacement, not an old File snapshot.
    edited = source.replace("id: 'crescent_oasis'", "id: 'reloaded'")
    replacement = folder / 'save.tmp'; replacement.write_text(edited, encoding='utf8'); replacement.replace(path)
    c.evaluate("document.querySelector('#reload').click()")
    wait(c, "__mapPreview.board?.custom.id==='reloaded'")
    path.rename(folder / '02-renamed.js'); added = folder / '03-added.js'
    added.write_text(source.replace("id: 'crescent_oasis'", "id: 'added'"), encoding='utf8')
    c.evaluate("document.querySelector('#local-maps').click()")
    wait(c, listing+"==='02-renamed.js,03-added.js'")
    assert c.evaluate('window.picks===1')
    c.evaluate("document.querySelector('#entries button:last-child').click()")
    wait(c, "__mapPreview.board?.custom.id==='added'")
    # Check the start location passed to both native dialogs, not the OS dialog UI.
    c.evaluate("document.querySelector('#local-maps').click()")
    wait(c, listing+"==='02-renamed.js,03-added.js'")
    c.evaluate("document.querySelector('#change-dir').click()")
    wait(c, 'window.picks===2 && dirOpts.startIn===testDir')
    c.evaluate("window.showOpenFilePicker=async opts=>{window.fileOpts=opts;return [await testDir.getFileHandle('02-renamed.js')]};document.querySelector('#open').click()")
    wait(c, "__mapPreview.board?.custom.id==='reloaded'")
    assert c.evaluate('fileOpts.startIn===testDir && fileOpts.id===dirOpts.id')
    # Some drag sources only expose a handle. Keep the normal protected-data timing:
    # requesting it later, outside dispatch, must not work.
    c.evaluate("""(async()=>{const h=await testDir.getFileHandle('02-renamed.js');
      const e=new Event('drop',{bubbles:true,cancelable:true});
      let active=true; e.dataTransfer={files:[],items:[{kind:'file',getAsFile:()=>null,
        getAsFileSystemHandle:()=>active?Promise.resolve(h):Promise.reject(Error('drop expired'))}]};
      document.querySelector('#gl').dispatchEvent(e); active=false;})()""")
    wait(c, "__mapPreview.board?.custom.id==='reloaded' && document.querySelector('#status').dataset.state==='ready'")


def audition_check(c):
    # Exercise UI selection, not private sampler functions. Wait for an actual rendered frame.
    result=c.evaluate("""(async()=>{
      const $=id=>document.getElementById(id), change=(id,val)=>{const el=$(id);el.value=val;
        if(el.value!==val)throw Error(id+' missing '+val);el.dispatchEvent(new Event('change'));},
        seek=n=>{const el=$('audit-phase');el.value=n;el.dispatchEvent(new Event('input'));},
        frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))),
        read=()=>__mapPreview.model,check=(v,msg)=>{if(!v)throw Error(msg);};
      change('model-category','怪物');change('model-id','skel');change('audit-mode','free');
      let clips=0; const poses={};
      for(const g of [...$('audit-group').options].map(o=>o.value)){
        change('audit-group',g);
        for(const id of [...$('audit-clip').options].map(o=>o.value)){
          change('audit-clip',id);seek(g==='死亡'?1000:437);await frame();const m=read(),a=m.audition;
          check(a.id===id && m.drawnSource==='audition' && m.parts>=14 && Number.isFinite(a.headY),id);
          if(g==='死亡')check(a.headY<.46,id+' end pose '+a.headY);
          if(id.startsWith('zombie-'))poses[id]=m.shin;
          if(g==='双手大剑')check(a.gripError<.012,id+' grip '+a.gripError);
          clips++;
        }
      }
      check(poses['zombie-left']!==poses['zombie-right'] && poses['zombie-left']!==poses['zombie-front'],'sidesteps');
      change('audit-group','双手大剑');change('audit-clip','great-cleave');change('audit-gear','great');seek(372);await frame();
      const m0=read(),bodies=new Set();let units=0;
      for(const group of ['首领','友方人物','怪物']){change('model-category',group);
        for(const id of [...$('model-id').options].map(o=>o.value)){change('model-id',id);
          if($('audit-mode-label').hidden){check($('audit-panel').hidden,'non-humanoid '+id);continue;}
          await frame();const m=read(),a=m.audition;
          check(a.id==='great-cleave' && a.phase===.372 && a.attachment==='great' && a.gripError<.012 && m.zoom===m0.zoom && m.yaw===m0.yaw,id+' lost comparison '+JSON.stringify(a)); bodies.add(a.body); units++;
        }
      }
      change('model-id','mummy');change('audit-gear','model');await frame();check(read().audition.attachment==='none','leaked equipment');
      change('audit-group','死亡');change('audit-clip','death-back');seek(998);$('model-motion').click();
      for(let i=0;i<10 && read().audition.phase<1;i++)await frame();
      check(read().audition.phase===1 && $('model-motion').getAttribute('aria-pressed')==='true','death end hold');
      change('audit-mode','unit');check(!read().audition && $('audit-panel').hidden,'did not leave audition');
      check(bodies.size===5 && units===22 && clips===38,'coverage '+[bodies.size,units,clips]);
      return {clips,models:units,bodies:[...bodies]};
    })()""")
    print('Free motion combinations, attachments, death hold and unchanged defaults:',result,flush=True)


def model_check(c):
    c.evaluate("document.querySelector('#show-model').click()")
    wait(c, 'Boolean(__mapPreview.model)')
    # Exercise the actual UI for every registered model and every tower tier, before opening a map.
    result = c.evaluate("""(() => {
      const $=id=>document.getElementById(id), group=$('model-category'), model=$('model-id'), tier=$('model-tier');
      const change=(el,v)=>{el.value=v; el.dispatchEvent(new Event('change'));};
      const counts={}, errors=[], soldiers={};
      for(const g of group.options) {
        change(group,g.value); counts[g.value]=model.options.length;
        for(const opt of Array.from(model.options)) {
          change(model,opt.value);
          if(g.value==='友方人物') soldiers[opt.value]=[$('model-info').textContent,$('model-actions').querySelector('[value=attack]')?.textContent];
          for(const lvl of ($('tier-label').hidden?[null]:['0','1','2'])) {
            if(lvl!==null) change(tier,lvl);
            if($('model-info').dataset.state==='error' || !(__mapPreview.model.radius>0)) errors.push($('model-info').textContent);
          }
        }
      }
      change(group,'友方人物'); change(model,'foot');
      return {counts,errors,soldiers};
    })()""")
    assert not result['errors'], result['errors']
    assert len(result['counts']) >= 8 and result['counts']['防御塔'] >= 4, result
    for unit, file, action in [('foot','footman','攻击'), ('torchbearer','footman','攻击'), ('bowman','bowman','拉弓攻击'),
                               ('hero-beacon-warden','hero-beacon-warden','攻击'),('hero-storm-caller','hero-storm-caller','施法攻击'),
                               ('hero-grave-keeper','hero-grave-keeper','施法攻击'),('hero-veteran','hero-veteran','挥剑攻击'),
                               ('hero-ranger','hero-ranger','拉弓攻击')]:
        info, label = result['soldiers'][unit]
        assert f'src/content/soldiers/{file}.js' in info and label == action, (info, label)
    audition_check(c)
    q = "document.querySelector"
    # Same 14 joints, same clock/camera; only the selected motion profile changes.
    for group, unit in [('怪物','skel'),('怪物','knight'),('怪物','mummy'),('友方人物','foot')]:
        c.evaluate(f"(() => {{const g={q}('#model-category'),m={q}('#model-id');g.value='{group}';g.onchange();m.value='{unit}';m.onchange();}})()")
        def source(name):
            c.evaluate(f"(() => {{const g={q}('#model-gait');g.value='{name}';g.onchange();}})()")
            c.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        assert not c.evaluate(f"{q}('#gait-label').hidden")
        for action in ('idle','walk','attack','hit','death'):
            c.evaluate(f"{q}('#model-actions [value={action}]').click()")
            wait(c, f"__mapPreview.model.action==='{action}' && __mapPreview.model.age>0 && __mapPreview.model.parts>0")
            c.evaluate(f"{q}('#model-motion').click()")
            if action=='death': continue  # debris is a simulation, not a seekable clip
            before=c.evaluate('__mapPreview.model')
            source('legacy'); other=c.evaluate('__mapPreview.model')
            assert other['drawnSource']=='legacy' and all(before[k]==other[k] for k in ('age','pitch','yaw','zoom','parts')),(unit,action)
            if unit=='foot':
                source('ual'); assert c.evaluate('__mapPreview.model.drawnSource')==('ual' if action in ('walk','idle') else 'refined')
            source('refined'); assert c.evaluate('__mapPreview.model.shin')==before['shin']
    for unit in ['torchbearer', 'bowman', 'hero-beacon-warden', 'hero-storm-caller', 'foot']:
        c.evaluate(f"(() => {{const m={q}('#model-id');m.value='{unit}';m.onchange();}})()")
        assert not c.evaluate(f"{q}('#gait-label').hidden")
    foot_radius = c.evaluate('__mapPreview.model.radius')
    for unit in ['foot', 'hero-storm-caller', 'hero-grave-keeper', 'hero-beacon-warden', 'hero-veteran', 'hero-ranger']:
        c.evaluate(f"""(() => {{ const model = {q}('#model-id'); model.value = '{unit}';
                    model.dispatchEvent(new Event('change')); }})()""")
        wait(c, f"__mapPreview.model.id==='{unit}' && __mapPreview.model.parts>0")
        if unit.startswith('hero-'):
            assert 1.05 < c.evaluate('__mapPreview.model.radius') / foot_radius < 1.55
        for action in ['walk','attack',*({'hero-veteran':['shoot'],'hero-ranger':['volley']}.get(unit,[])),'hit','death','death','idle']:
            c.evaluate(f"{q}('#model-actions [value={action}]').click()")
            wait(c, f"__mapPreview.model.action==='{action}' && __mapPreview.model.age>0 && __mapPreview.model.parts>0")
    c.evaluate(f"{q}('#model-motion').click()")
    original = c.evaluate('__mapPreview.model')
    x,y = c.evaluate('[innerWidth*.6,innerHeight*.8]')
    for event, xx, yy, buttons in [('mousePressed',x,y,1),('mouseMoved',x+50,y-16,1),('mouseReleased',x+50,y-16,0)]:
        c.call('Input.dispatchMouseEvent',type=event,x=xx,y=yy,button='left',buttons=buttons)
    c.call('Input.dispatchMouseEvent', type='mouseWheel', x=x,y=y,deltaX=0,deltaY=-180)
    wait(c, f"__mapPreview.model.yaw!=={original['yaw']} && __mapPreview.model.zoom>1")
    assert c.evaluate('__mapPreview.model.age') == original['age']
    c.evaluate(f"{q}('#model-fit').click()")
    wait(c, f"__mapPreview.model.yaw==={original['yaw']} && __mapPreview.model.zoom===1")
    assert c.evaluate('!window.__cw && !__mapPreview.board')
    c.evaluate(f"{q}('#show-map').click()")
    print('Standalone models and tower tiers, character actions, orbit/zoom/reset:',result['counts'],flush=True)


def effect_check(c):
    c.call('Page.navigate', url=(HERE / 'index.html').as_uri()+'#inspect=1&seed=4')
    wait(c, '!!window.__mapPreview')
    c.evaluate("window.glContexts=new Set(); const context=HTMLCanvasElement.prototype.getContext; "
               "HTMLCanvasElement.prototype.getContext=function(...args){const gl=context.apply(this,args);if(gl && args[0]==='webgl2')glContexts.add(gl);return gl;}; "
               "window.errors=[]; addEventListener('error',e=>errors.push(e.message)); "
               "addEventListener('unhandledrejection',e=>errors.push(String(e.reason))); "
               "window.$=id=>document.getElementById(id); window.tab=id=>$('show-'+id).click(); "
               "window.select=(id,v)=>{const s=$(id); s.value=v; s.dispatchEvent(new Event('change'))}; tab('effect')")
    wait(c, '__mapPreview.effect?.elapsed>0')
    ids=c.evaluate("Array.from($('effect-catalog').options,o=>o.value)")
    assert sorted(ids)==sorted(p.stem[5:] for p in (ROOT/'src/content/effects').glob('prod_*.js'))
    assert c.evaluate("!__mapPreview.board && !__mapPreview.model && document.querySelectorAll('canvas').length===1")
    c.evaluate("$('effect-loop').checked=false;select('effect-catalog','spire-chain')")
    assert c.evaluate("$('effect-replay').click(); !__mapPreview.effect.discharged && !__mapPreview.effect.bolts")
    wait(c, '__mapPreview.effect.discharged')
    # The charged projectile owns neither a light slot nor a persistent emitter.
    c.evaluate("select('effect-catalog','fire-missile')")
    assert c.evaluate("(s=>s.caster && !s.launched && !s.landed && !s.lights)(__mapPreview.effect.sample)")
    wait(c, '__mapPreview.effect.sample.launched && !__mapPreview.effect.sample.landed')
    wait(c, '__mapPreview.effect.sample.landed')
    c.evaluate("$('effect-replay').click(); tab('model')")
    assert c.evaluate("(s=>!s.caster && !s.launched && !s.landed && !s.lights)(__mapPreview.effect.sample)")
    c.evaluate("tab('effect')")
    assert c.evaluate("(s=>s.caster && !s.launched)(__mapPreview.effect.sample)")
    # Two frames only verify startup. Exercise the terminal events using simulation time.
    for name,miss,check in [
        ('fire-arrow',False,'s.landed && !s.body && !s.lights'),
        ('fire-arrow',True,'s.landed && s.body && !s.lights'),
        ('bombard-shot',False,'s.landed && !s.body && s.debris===5'),
        ('soul-bolt',False,'s.landed && !s.body && !s.debris'),
        ('skeleton-rise',False,'s.forming===6'),
        ('monster-summon',False,'!s.forming && !s.debris'),
        ('magma-rage',False,'s.entered'), ('ghost-phase',False,'s.entered')]:
        c.evaluate("$('effect-miss').checked="+json.dumps(miss)+";select('effect-catalog',"+json.dumps(name)+")")
        assert c.evaluate("$('effect-miss').parentElement.hidden==="+json.dumps(name!='fire-arrow'))
        wait(c, '__mapPreview.effect.elapsed>1.12 || errors.length')
        assert c.evaluate('(s=>!errors.length && ('+check+'))(__mapPreview.effect.sample)'), (name,miss,c.evaluate('[__mapPreview.effect,errors]'))
    c.evaluate("select('effect-catalog','fire-arrow')")
    assert c.evaluate("!__mapPreview.effect.sample.landed && __mapPreview.effect.sample.lights===1")
    c.evaluate("tab('model')")
    assert c.evaluate("!__mapPreview.effect.sample.body && !__mapPreview.effect.sample.lights && !__mapPreview.effect.sample.forming")
    c.evaluate("tab('effect')")
    for effect in ids:
        c.evaluate("select('effect-catalog',"+json.dumps(effect)+")")
        wait(c, '__mapPreview.effect.elapsed>0')
    c.evaluate("$('effect-loop').checked=$('effect-move').checked=false; tab('model'); select('model-category','友方人物'); select('model-id','foot'); tab('effect')")
    assert c.evaluate("$('effect-catalog').value==="+json.dumps(ids[-1])+" && !$('effect-move').checked && !$('effect-loop').checked")
    # An imported recipe remains a studio-only selection, replays from zero on re-entry.
    text=(ROOT/'src/content/effects/prod_level-up.js').read_text(encoding='utf8').replace("'level-up'", "'fixture-effect'")
    drop(c,text); wait(c, "__mapPreview.effect.id==='fixture-effect'")
    assert c.evaluate("tab('model'); const m=__mapPreview.model.id; tab('effect'); m==='foot' && __mapPreview.effect.elapsed===0 && __mapPreview.effect.attached===1")
    drop(c, 'registerMap({id:"wrong-tab"})'); wait(c, "$('effect-status').textContent.includes('地图')")
    assert c.evaluate("__mapPreview.effect.id==='fixture-effect' && !$('maps').querySelector('[value=wrong-tab]')")
    # A late file read must not start a new effect after the user left the studio.
    c.evaluate("const e=new Event('drop',{cancelable:true});e.dataTransfer={files:[{text:()=>new Promise(r=>window.finishRead=r)}]};window.dispatchEvent(e);tab('map');finishRead("+json.dumps(text.replace('fixture-effect','late-file'))+");")
    # Interrupt after a real build slice, before the map/camera/lighting can be installed.
    c.evaluate("""const observer=new MutationObserver(()=>{if($('status').dataset.state==='loading' &&
        !$('status').textContent.includes('正在读取')){observer.disconnect(); tab('effect');select('effect-catalog','beacon-fire');}});
        observer.observe($('status'),{childList:true});select('maps','lakevale_pass');""")
    wait(c, "document.body.dataset.view==='effect' && __mapPreview.effect.elapsed>.12")
    assert c.evaluate("!__mapPreview.board && __mapPreview.effect.flames===1 && !$('effect-catalog').querySelector('[value=late-file]')")
    c.evaluate("tab('map')"); wait(c,"__mapPreview.board?.custom.id==='lakevale_pass' && $('status').dataset.state==='ready'")
    assert c.evaluate("$('maps').value==='lakevale_pass' && __mapPreview.board.group.parent.isScene")
    c.evaluate("window.mapGroup=__mapPreview.board.group;tab('effect');select('effect-catalog','storm-chain')")
    assert c.evaluate("!mapGroup.parent && __mapPreview.effect.flames===0 && $('effect-loop').checked===false")
    assert c.evaluate("$('effect-replay').click(); __mapPreview.effect.bolts===3")
    c.evaluate("tab('model');tab('map')"); wait(c,'!!mapGroup.parent && __mapPreview.time>0')
    assert c.evaluate("__mapPreview.board.group===mapGroup && __mapPreview.effect.bolts===0 && __mapPreview.effect.flames===__mapPreview.board.flames.length && glContexts.size===1 && !errors.length"), c.evaluate('errors')
    print('Effects: all',len(ids),'recipes, import/replay, selections, interrupted map build and clean scene switches OK.', flush=True)


def check(c):
    c.call('Emulation.setDeviceMetricsOverride', width=1280, height=720, deviceScaleFactor=1, mobile=False)
    stages = [('stonebound_forest', '01-stonebound-forest.js'), ('crescent_oasis', '02-crescent-oasis.js'),
              ('lakevale_pass', '03-lakevale-pass.js'), ('stonebound_town', '04-stonebound-town.js')]
    refs = {}
    for key, _ in stages:
        c.call('Page.navigate', url='about:blank')
        c.call('Page.navigate', url=(ROOT / 'index.html').as_uri() + '#manual=1&seed=4&map=' + key)
        wait(c, 'Boolean(window.__cw)')
        c.evaluate('__cw.tick(1/60,true)')
        refs[key] = c.evaluate('(%s)(__cw.G.B)' % SIGNATURE)
    c.call('Page.navigate', url=(HERE / 'index.html').as_uri() + '#inspect=1&seed=4')
    wait(c, 'Boolean(window.__mapPreview)')
    assert c.evaluate('!window.__cw && __mapPreview.board === null')
    model_check(c)
    # The shipped file:// page must work without directory access or a native file picker.
    c.evaluate("window.pickerCalls=0;window.showDirectoryPicker=window.showOpenFilePicker="
               "()=>{pickerCalls++;throw Error('Built-in map requested a file picker')}")
    options = c.evaluate("Array.from(document.querySelector('#maps').options,o=>o.value).filter(Boolean)")
    assert {key for key, _ in stages} <= set(options)
    for key in ('stonebound_town', 'stonebound_forest', 'stonebound_town'):
        c.evaluate("(()=>{const s=document.querySelector('#maps');s.value=%s;s.dispatchEvent(new Event('change'))})()" % json.dumps(key))
        wait(c, "document.querySelector('#status').dataset.state==='ready' && __mapPreview.board?.custom.id===" + json.dumps(key))
        assert c.evaluate('(%s)(__mapPreview.board)' % SIGNATURE) == refs[key]
        assert c.evaluate("!pickerCalls && document.querySelector('#reload').disabled")
    doc = c.call('DOM.getDocument')['root']['nodeId']
    node = c.call('DOM.querySelector', nodeId=doc, selector='#file')['nodeId']
    for i, (key, name) in enumerate([*stages, stages[0]]):
        c.evaluate('void(window.oldGroup = __mapPreview.board?.group)')
        path = ROOT / 'src/content/maps' / name
        if i == 0: c.call('DOM.setFileInputFiles', nodeId=node, files=[str(path)])
        else: disk_drop(c, path, x=20 if i==1 else 480, y=20 if i==1 else 320)
        wait(c, "__mapPreview.board?.custom.id === %s && document.querySelector('#status').dataset.state==='ready'" % json.dumps(key))
        assert c.evaluate('!window.__cw && !window.oldGroup?.parent && __mapPreview.board.group.parent.isScene')
        sig = c.evaluate('(%s)(__mapPreview.board)' % SIGNATURE)
        assert c.evaluate("document.querySelector('#maps').value==='' && !document.querySelector('#reload').disabled")
        assert sig == refs[key], (key, [k for k in sig if sig[k] != refs[key][k]])
        print(key, sig['vertices'], 'vertices; mesh, routes, pads and bridges match', flush=True)
    clock = c.evaluate('__mapPreview.time'); wait(c, '__mapPreview.time > ' + str(clock))
    c.evaluate("document.querySelector('#motion').click()")
    frozen = c.evaluate('__mapPreview.time')
    # Verify that the camera moves on real input and returns exactly to the overview.
    before = c.evaluate("document.querySelector('#gl').getBoundingClientRect().width")
    x, y = before * .6, c.evaluate("innerHeight * .6")
    camera = "__mapPreview.board.group.parent.children.find(o=>o.isCamera)"
    span = c.evaluate(camera + '.top')
    c.call('Input.dispatchMouseEvent', type='mouseWheel', x=x, y=y, deltaX=0, deltaY=-300)
    wait(c, camera + '.top < ' + str(span))
    old_x = c.evaluate(camera + '.position.x')
    c.call('Input.dispatchMouseEvent', type='mousePressed', x=x, y=y, button='left', buttons=1, clickCount=1)
    c.call('Input.dispatchMouseEvent', type='mouseMoved', x=x+25, y=y+12, buttons=1)
    c.call('Input.dispatchMouseEvent', type='mouseReleased', x=x+25, y=y+12, button='left', clickCount=1)
    wait(c, camera + '.position.x !== ' + str(old_x))
    c.evaluate("document.querySelector('#fit').click()")
    wait(c, camera + '.top === ' + str(span))
    pose = c.evaluate(camera + '.position.toArray()')
    for event, xx, yy, button, buttons in [('mousePressed',x,y,'right',2), ('mouseMoved',x+40,y+25,'none',2), ('mouseReleased',x+40,y+25,'right',0)]:
        c.call('Input.dispatchMouseEvent', type=event, x=xx, y=yy, button=button, buttons=buttons)
    wait(c, camera + '.position.y !== ' + str(pose[1]))
    # Switching scenes must not reset a panned/rotated board, restart its paused clock,
    # or leave the model using the board's off-centre camera to cull its debris.
    turned = c.evaluate(camera + '.position.toArray()')
    c.evaluate("document.querySelector('#show-model').click(); document.querySelector('#model-actions [value=death]').click()")
    wait(c, "__mapPreview.model.age>.15 && __mapPreview.model.parts>0")
    c.evaluate("document.querySelector('#show-map').click()")
    assert c.evaluate(camera + '.position.toArray()') == turned
    assert c.evaluate('__mapPreview.time') == frozen
    c.evaluate("document.querySelector('#fit').click()")
    wait(c, 'JSON.stringify('+camera+'.position.toArray())===JSON.stringify('+json.dumps(pose)+')')
    c.evaluate("document.querySelector('#motion').click()")
    wait(c, '__mapPreview.time > ' + str(frozen))
    drop(c, 'not valid JS!')
    wait(c, "document.querySelector('#status').dataset.state==='error'")
    # Simulate saving and re-dropping the same stage, with a new ID, pad list and a story trap.
    source = (ROOT / 'src/content/maps' / stages[1][1]).read_text(encoding='utf8')
    source = source.replace("id: 'crescent_oasis'", "id: 'edited'").replace('pads: [[-21,15],', 'pads: [')
    # Wrap the edited standalone map in the former inline-stage format; never execute its story.
    drop(c, "{ const registerMap = map => registerStage({map, story:{onStart(){window.storyRan=true;}}});\n" + source + "\n}")
    wait(c, "__mapPreview.board?.custom.id==='edited' && document.querySelector('#status').dataset.state==='ready'")
    assert c.evaluate('!window.storyRan && __mapPreview.board.pads.length===17')
    c.evaluate("const dt = new DataTransfer();dt.setData('text/plain','file:///path.js');window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))")
    assert c.evaluate("document.querySelector('#status').textContent.includes('没有收到可读文件')")
    # Chromium treats the OS temp tree as sensitive; use an isolated sibling of this test.
    with tempfile.TemporaryDirectory(prefix='cw-stages-check-', dir=HERE) as tmp:
        folder = Path(tmp).resolve(); assert folder.parent == HERE
        directory_check(c, folder, ROOT / 'src/content/maps' / stages[1][1])
    print('Native file drops, dynamic directory, disk reload, animation/pause, orbit, recovery and no story: OK')


if __name__ == '__main__':
    with browser_profile() as temp, chromium_page(temp) as browser:
        effect_check(browser)
        if '--effects-only' not in sys.argv: check(browser)
