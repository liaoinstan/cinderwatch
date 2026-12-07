"""Compare the joined board with the pre-join map from git, in the same renderer."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/map-preview'))
from check import browser_profile, chromium_page, drop, wait

MAP = 'src/content/maps/01-stonebound-forest.js'
# Check every vertex attribute of every exterior triangle, not just prop centers.
# Water/height samples and the siege routes are protected across the entire board.
SIGNATURE = '''b => {
  const result = {}, buf = new Float32Array(1), word = new Uint32Array(buf.buffer);
  let h, count;
  function add(x) {buf[0]=x; h=Math.imul(h^word[0],16777619); count++;}
  function reset() {h=2166136261; count=0;}
  function save(key) {result[key]=[count,h>>>0]; reset();}
  reset(); b.group.updateMatrixWorld(true);
  b.group.traverse(o=>{
    const attrs=o.geometry?.attributes; if(!attrs) return;
    const {position:p}=attrs, a=p.array, m=o.matrixWorld.elements;
    for(let v=0;v<p.count;v+=3){
      const z=m[14]+(a[v*3+2]+a[v*3+5]+a[v*3+8])/3;
      if(z < -30.3) continue; // Back of the east gate; the original battlefield lies south.
      for(const t of Object.values(attrs)) {
        for(let i=v*t.itemSize;i<(v+3)*t.itemSize;i++) add(t.array[i]);
      }
      add(m[12]); add(m[13]); add(m[14]);
    }
  }); save('exterior mesh, water and shadows');
  for(let z=-b.wbh;z<=b.wbh;z+=.5) for(let x=-b.wbh;x<=b.wbh;x+=.5){
    add(b.heightAt(x,z)); add(b.seaSdfAt(x,z)); add(b.dStrAt(x,z));
    if(z>=-30.3) add(b.playSdfAt(x,z));
  } save('relief, shoreline, river and exterior fog');
  for(const r of b.routes) for(const a of [r.px,r.py,r.pz]) for(const x of a) add(x);
  save('siege routes'); result.bridges=b.bridges; result.pads=b.pads.map(p=>[p.x,p.y,p.z,p.face]);
  return result;
}'''


def check(c):
    original = subprocess.check_output(['git','show','50c79dd:'+MAP], cwd=ROOT).decode('utf-8')
    joined = (ROOT / MAP).read_text(encoding='utf-8')
    c.call('Page.navigate',url=(ROOT / 'tools/map-preview/index.html').as_uri()+'#inspect=1&seed=4')
    wait(c,'!!window.__mapPreview')
    shots = []
    for source, attached in [(original, False), (joined, True)]:
        drop(c, source)
        wait(c,"document.querySelector('#status').dataset.state==='ready' && "
             "__mapPreview.board?.custom.id==='stonebound_forest' && "
             f"Boolean(__mapPreview.board.district)==={str(attached).lower()}")
        shots.append(c.evaluate('('+SIGNATURE+')(__mapPreview.board)'))
    assert shots[0] == shots[1], [key for key in shots[0] if shots[0][key]!=shots[1][key]]
    print('Exterior matches 50c79dd:', {k:v for k,v in shots[1].items() if k not in ('bridges','pads')})


if __name__ == '__main__':
    with browser_profile() as profile, chromium_page(profile) as c:
        check(c)
