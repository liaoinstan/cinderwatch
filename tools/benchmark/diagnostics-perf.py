"""A/B the actual rAF loop against a pre-diagnostics benchmark page from git (not the manual fixture loop)."""
import argparse
import json
import io
from pathlib import Path
import subprocess
import tempfile
import time
from run import browser_profile, chromium_page
from watch import observe

HERE = Path(__file__).resolve().parent
HOOK = """window.startDense = () => { fixture('dense',benchPopulation('dense',200)); G.gateSupport=null;
  G.speed=1; _last=performance.now(); requestAnimationFrame(frame); }; """
MEASURE = """(async () => {
  const {G} = __cw, stamp=()=>new Promise(requestAnimationFrame);
  function stats(v){const a=v.slice().sort((x,y)=>x-y),q=f=>+a[Math.ceil(f*a.length)-1].toFixed(2);return {n:a.length,p95:q(.95),p99:q(.99),max:q(1),over25:v.filter(n=>n>25).length};}
  // FRAME_MIN_MS can skip every other rAF on a 120 Hz monitor; count only simulated game frames.
  async function drawn(){const before=G.t;let ts;do{ts=await stamp();}while(G.t===before);return ts;}
  startDense(); for(let i=0;i<40;i++)await drawn();
  const begin=await drawn(), combat=[], fog=[], writesAtStart=writes.length; let t=begin, low=Infinity;
  while(t-begin<11500){const u=await drawn();combat.push(u-t);t=u;low=Math.min(low,G.mons.length+G.men.length);}
  const combatWrites=writes.length-writesAtStart;
  if(low!==200)throw Error('population changed '+low);
  for(let i=0;i<2;i++) { __cw.setPhase('fogOut'); const start=t;
    do {const u=await drawn();fog.push(u-t);t=u;if(t-start>30000)throw Error('transition timed out');}while(G.phase!=='play'); }
  return {combat:stats(combat),transitions:stats(fog),combatWrites, diagnosticWrites:writes.length,maxSetItemMs:+Math.max(0,...writes).toFixed(2)};
})()"""


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference', help='git revision with a compatible benchmark fixture')
    parser.add_argument('--output', type=Path, required=True)
    args=parser.parse_args()
    previous=subprocess.check_output(['git','show',args.reference+':tools/benchmark/play.html'],cwd=HERE.parents[1]).decode('utf8')
    rows=[]
    with tempfile.TemporaryDirectory() as tmp:
        docs={}
        for name, text in [('before',previous),('after',(HERE/'play.html').read_text('utf8'))]:
            docs[name]=Path(tmp)/(name+'.html');needle='const battleQuality ='; assert text.count(needle)==1
            docs[name].write_text(text.replace(needle,HOOK.replace('\n',' ')+needle),'utf8')
        # Fresh isolated browser per replicate; a terminated renderer must not erase earlier rows.
        for mode in ('before','after','after','before'):
            with browser_profile() as profile, chromium_page(profile) as c:
                journal=io.StringIO(); observe(c, journal)
                c.call('Emulation.setDeviceMetricsOverride',width=1280,height=720,deviceScaleFactor=1,mobile=False)
                c.call('Page.addScriptToEvaluateOnNewDocument',source="window.writes=[];const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){const t=performance.now();orig.call(this,k,v);if(k.startsWith('cinderwatch.diag.'))writes.push(performance.now()-t)};")
                browser=c.call('Browser.getVersion')['product']
                row={'mode':mode}
                try:
                    c.call('Page.navigate',url=docs[mode].as_uri()+'#manual=1&batch=1&map=stonebound_forest&seed=4&noscale=1')
                    deadline=time.monotonic()+90
                    while not c.evaluate('!!window.__cw'):
                        if time.monotonic()>deadline: raise RuntimeError('Boot timed out')
                        time.sleep(.1)
                    row.update(c.evaluate(MEASURE))
                except RuntimeError as exc:
                    row['error']=str(exc)
                    row['journalTail']=[json.loads(line) for line in journal.getvalue().splitlines()[-3:]]
                rows.append(row); print(mode, row.get('error') or row['combat'], flush=True)
                args.output.write_text(json.dumps(dict(browser=browser,reference=args.reference,viewport=[1280,720],rows=rows),indent=2)+'\n','utf8')
    if any('error' in row for row in rows): raise SystemExit('Incomplete samples. Read the saved journal tail.')


if __name__=='__main__': main()
