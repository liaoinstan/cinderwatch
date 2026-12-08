// Actual recipes and FX update path; capture existing batch submissions, not screenshots.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../src'), ctx=vm.createContext({assert,THREE:{Vector3:class {},Color:class {}}});
const run=s=>vm.runInContext(s,ctx), load=file=>run(fs.readFileSync(path.join(root,file),'utf8'));
for(const f of ['engine/core/math','engine/core/registry','engine/presentation/effects']) load(f+'.js');
for(const file of fs.readdirSync(path.join(root,'content/effects'))) {
  load('content/effects/'+file); assert(run('!!EFFECTS['+JSON.stringify(file.slice(0,-3))+']'));
}
run(`
const CAM={yaw:0,elev:0}, inView=x=>Math.abs(x)<20;
function batch(){return {entries:[],begin(){this.entries.length=0;},push(...args){this.entries.push(args);},end(){}};}
FX.add=batch(); FX.segs=batch(); FX.alpha=batch(); FX.decals={clear(){},update(){}};
const actor={x:0,y:0,z:0,scale:1.2}, buddy={x:6,y:1,z:2,scale:.8};
const start=dt=>updateFX(dt,0);
const flame=EFFECTS['beacon-fire'].play(actor);assert.equal(flame.layers,3);assert.equal(flame.smoke,5);
const vent=EFFECTS['ember-vent'].play(buddy); assert.equal(vent.layers,0);assert.equal(vent.smoke,1.3);removeFlame(flame);removeFlame(vent);
const hand=EFFECTS['hand-torch'].play(actor), bomb=EFFECTS['bomber-fire'].play(buddy);
assert.equal(hand.size,.36);assert.equal(bomb.size,.3);assert.equal(hand.embers,.45);removeFlame(hand);removeFlame(bomb);
EFFECTS['chain-lightning'].play([0,1,0],[2,2,3],2);
assert.equal(FX.bolts.length,1);assert.equal(FX.parts.length,5);assert.equal(FX.timed.length,1);clearFX();
registerEffect({id:'fixture-beam',kind:'attached',play(p){attachFX(p,2,3,(p,t,s)=>FX.segs.push(p.x,p.y,p.z,.3,p.x,p.y+1,p.z,.3,0,0,2,1));}});
EFFECTS['level-up'].play(actor); EFFECTS['fixture-beam'].play(buddy);
start(.1);Object.assign(actor,{x:2,y:1,z:3});endFX(.1); // movement happened AFTER updateFX
let beam=FX.segs.entries.find(a=>a[0]===2), ring=FX.add.entries[0];
assert.equal(FX.segs.entries.length,2);assert.equal(FX.add.entries.length,1);
assert.equal(beam[2],3);assert.equal(beam[1],1.08);assert(beam[5]>actor.y+3 && beam[3]>beam[7]*10);
assert.deepEqual([ring[0],ring[1],ring[2]],[beam[0],beam[1],beam[2]]);assert.equal(ring[14],1);
const second=FX.segs.entries.find(a=>a[0]===6);assert.equal(second[8],0);assert.equal(second[10],2);
actor.x=80;start(.1);endFX(.1);assert.equal(FX.segs.entries.length,1);assert.equal(FX.add.entries.length,0);
actor.x=-4;start(.1);endFX(.1);assert.equal(FX.add.entries[0][0],-4);
buddy.dead=true;start(.1);endFX(.1);assert.equal(FX.attached.length,1);
actor.x=80;start(.6);endFX(.6);assert.equal(FX.attached.length,0);
EFFECTS['level-up'].play(actor); actor.gone=true;start(0);endFX(0);assert.equal(FX.attached.length,0);
actor.gone=false;EFFECTS['level-up'].play(actor);clearFX();assert.equal(FX.attached.length,0);
`);
console.log('Effects: standalone registrations, flame variants, lightning, same-frame moving cone/ring, offscreen return/expiry, removal, clear and independent beam OK.');
