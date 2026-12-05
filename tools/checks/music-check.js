// Verify the game's score scheduler without waiting for several real-time loops.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = file => fs.readFileSync(path.join(__dirname, '../../src', file), 'utf8');

const timers = new Map(), tones = [];
let context, nextTimer = 0;
const param = () => ({ setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const node = () => ({ connect() {}, disconnect() {} });
class AudioContext {
  state = 'suspended';
  sampleRate = 22050;
  currentTime = 0;
  constructor() { assert.equal(context, undefined, 'one context per page'); context = this; }
  resume() { this.state = 'running'; this.onstatechange(); return Promise.resolve(); }
  suspend() { this.state = 'suspended'; this.onstatechange(); return Promise.resolve(); }
  createGain() { return { ...node(), gain: param() }; }
  createStereoPanner() { return { ...node(), pan: param() }; }
  createBiquadFilter() { return { ...node(), frequency: param(), Q: param(), gain: param() }; }
  createDynamicsCompressor() { return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }; }
  createConvolver() { return node(); }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { duration: length / sampleRate, getChannelData: i => data[i] };
  }
  createBufferSource() { return { ...node(), start() {}, stop() {} }; }
  createOscillator() {
    return { ...node(), frequency: param(), detune: param(),
      start(at) { this.at = at; tones.push(this); }, stop(end) { this.end = end; } };
  }
}
const { AU, BEACON_VIGIL: score } = vm.runInNewContext([
  source('engine/presentation/audio.js'), source('content/music/01-beacon-vigil.js'),
  'AU.setScore(BEACON_VIGIL); ({ AU, BEACON_VIGIL });',
].join('\n'), {
  window: { AudioContext },
  setInterval(fn) { timers.set(++nextTimer, fn); return nextTimer; },
  clearInterval(id) { timers.delete(id); },
});

AU.setMuted(true);
assert.equal(AU.unlock(false), false);
assert.equal(context, undefined, 'respect the saved mute preference on the title');
AU.setMuted(false);
assert.equal(AU.unlock(false), false);
assert.equal(tones.length, 0, 'no scheduled voices before the browser allows audio');
assert.equal(timers.size, 0);
assert.equal(AU.unlock(), true);
assert.equal(timers.size, 1);
assert.equal(tones.filter(o => o.type === 'sawtooth').length, 8, 'first title chord starts without a battle');

function tick(t) {
  assert.equal(timers.size, 1);
  context.currentTime = t;
  timers.values().next().value();
}
const start = tones[0].at;
for (let n = 1; n <= 320; n++) tick(n / 8);
AU.setPaused(true);
assert.equal(context.state, 'suspended');
assert.equal(timers.size, 0);
assert.equal(context.currentTime, 40);
AU.setPaused(false);
assert.equal(context.state, 'running');
assert.equal(timers.size, 1);
for (let n = 321; n <= 968; n++) tick(n / 8);

const seconds = 60 / score.bpm, period = score.beats * seconds;
assert.equal(period, 60);
const pads = tones.filter(o => o.type === 'sawtooth');
const piano = tones.filter(o => o.type === 'triangle');
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
for (let j = 0; j < 2; j++) {
  for (let i = 0; i < score.chords.length; i++) close(pads[(j * score.chords.length + i) * 8].at, start + j * period + score.chords[i][0] * seconds);
  for (let i = 0; i < score.melody.length; i++) {
    const [beat, note] = score.melody[i], o = piano[j * score.melody.length + i];
    close(o.at, start + j * period + beat * seconds);
    close(o.frequency.value, 440 * 2 ** ((note - 69) / 12));
  }
}
assert.ok(pads[score.chords.length * 8 - 1].end > pads[score.chords.length * 8].at, 'the last chord tail overlaps the first chord');
const count = tones.length;
tick(236);
assert.equal(tones.length - count, 9, 'after a long stall recover just the active pad, with no backlog');
assert.equal(tones[count].at, 236.01);
console.log('Beacon Vigil: gated unlock, 60-second loop, overlapping seam, suspend/resume and stall recovery passed');
