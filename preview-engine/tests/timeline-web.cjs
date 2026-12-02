'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const defaultWasm = path.resolve(__dirname, '../target/wasm32-unknown-unknown/release/preview_engine.wasm');
const wasmPath = process.argv[2] || defaultWasm;
const wasmModule = new WebAssembly.Module(fs.readFileSync(wasmPath));
const imports = {};
for (const entry of WebAssembly.Module.imports(wasmModule)) {
  assert.equal(entry.kind, 'function');
  (imports[entry.module] ??= {})[entry.name] = () => { throw new Error(`Unexpected timeline import: ${entry.name}`); };
}
const wasm = new WebAssembly.Instance(wasmModule, imports);
const window = {};
const script = fs.readFileSync(path.resolve(__dirname, '../../js/timeline-engine.js'), 'utf8');
vm.runInNewContext(script, { window });
const api = window.miroTimeline;
const durationOf = clip => clip.duration;
const tracks = [
  { id: 'video', type: 'video', main: true },
  { id: 'hidden', type: 'video', hide: true },
  { id: 'overlay', type: 'video', mute: true },
  { id: 'audio', type: 'audio' },
];
const clips = [
  { id: 0, tr: 'overlay', start: 0, duration: 3 },
  { id: 1, tr: 'video', start: 0, duration: 1 },
  { id: 2, tr: 'video', start: 1, duration: 1 },
  { id: 3, tr: 'audio', start: 1, duration: 2 },
  { id: 4, tr: 'hidden', start: 1, duration: 1 },
  { id: 5, tr: 'overlay', start: 0, duration: 2 },
];

const visualIds = result => Array.from(result, ([clip, track]) => `${clip.id}:${track.id}`);
const ids = result => Array.from(result, item => item.id);
assert.deepEqual(visualIds(api.plan(tracks, clips, 1, durationOf)), ['2:video', '0:overlay', '5:overlay']);
window.miroEngine = wasm;

const visible = visualIds(api.plan(tracks, clips, 1, durationOf));
assert.deepEqual(visible, ['2:video', '0:overlay', '5:overlay']);
assert.deepEqual(visualIds(api.plan(tracks, clips, 1 - 1e-8, durationOf)), ['1:video', '0:overlay', '5:overlay']);
const preroll = 1 - .8;
assert.deepEqual(ids(api.sync(tracks, clips, preroll, durationOf)), [0, 1, 2, 3, 4, 5]);
assert.deepEqual(ids(api.sync(tracks, clips, preroll - 1e-8, durationOf)), [0, 1, 5]);

// Another scope can reuse the raw output buffer while the component retains its parent result.
const parent = api.plan(tracks, clips, 1, durationOf);
const childClips = [{ id: 7, tr: 'video', start: 0, duration: 1 }];
assert.deepEqual(visualIds(api.plan(tracks, childClips, .5, durationOf)), ['7:video']);
assert.deepEqual(visualIds(parent), visible);
assert.deepEqual(visualIds(api.plan([tracks[0], tracks[0]], clips, 1, durationOf)), ['2:video', '2:video']);

clips[2].start = 2;
tracks[1].hide = false;
api.invalidate();
assert.deepEqual(visualIds(api.plan(tracks, clips, 1, durationOf)), ['4:hidden', '0:overlay', '5:overlay']);
clips.push({ id: 8, tr: 'video', start: .5, duration: 1.5 });
assert.deepEqual(visualIds(api.plan(tracks, clips, 1, durationOf)), ['8:video', '4:hidden', '0:overlay', '5:overlay']);

const layers = [
  { id: 0, row: 3, on: true, start: 0, dur: 2 },
  { id: 1, row: 2, on: true, full: true },
  { id: 2, row: 2, on: true, start: 1, dur: 1 },
  { id: 3, row: 1, on: false, start: 0, dur: 10 },
  { id: 4, on: true, start: .2, dur: .1 },
];
assert.deepEqual(ids(api.effects(layers, 2, 2)), [1, 2, 0]);
assert.deepEqual(ids(api.effects(layers, 2 + 1e-8, 2)), []);
assert.deepEqual(ids(api.effects(layers, .3, 2)), [1, 0, 4]);
assert.deepEqual(ids(api.effects(layers, .2 + .1, 2)), [1, 0]);
assert.deepEqual(ids(api.effects(layers, 2.1, 2.2)), [1]);
layers[3].on = true;
api.invalidate();
assert.deepEqual(ids(api.effects(layers, 2, 2)), [3, 1, 2, 0]);

const curve = [[0, .3], [.25, 3], [.7, .1], [1, 2.3]];
function numericExamples() {
  const results = [];
  for (let index = -1; index <= 101; index++) {
    const time = index / 100;
    for (const envelope of ['flat', 'soft', 'hit', 'fade', 'rise']) results.push(api.envelope(envelope, time));
    for (const fps of [24, 25, 30, 50, 60]) results.push(api.frame(time, fps), api.lastFrame(time, fps));
    results.push(api.curveIntegral(curve, time), api.curveRate(curve, time), ...api.ramp(curve, 10, 2, 4, time * 4));
  }
  return results;
}

for (const update of [() => {}, () => { curve[2][1] = 1.75; }, () => { curve.splice(1, 0, [.125, 2.2]); }]) {
  window.miroEngine = wasm;
  update();
  const active = numericExamples();
  window.miroEngine = undefined;
  const fallback = numericExamples();
  active.forEach((value, index) => assert.ok(Math.abs(value - fallback[index]) < 1e-10));
}

function originalRuler(duration, pps, fps, left, right) {
  const ticks = [], frames = [];
  const step = [1 / fps, 2 / fps, 5 / fps, 10 / fps, .5, 1, 2, 5, 10, 30, 60]
    .find(candidate => candidate * pps >= 42) || 60;
  const visible = time => time * pps >= left && time * pps <= right;
  for (let index = 0; index <= Math.ceil((duration + 9) / step); index++) {
    const time = index * step;
    if (visible(time)) ticks.push([time, Math.abs(time - Math.round(time)) < 1e-6]);
  }
  if (pps / fps >= 7 && step > 1 / fps) {
    for (let index = 0; index <= Math.ceil((duration + 9) * fps); index++) {
      const time = index / fps, position = time / step;
      if (visible(time) && Math.abs(position - Math.round(position)) >= 1e-6) frames.push(time);
    }
  }
  return { ticks, frames };
}

for (const engine of [undefined, wasm]) {
  window.miroEngine = engine;
  for (const fps of [24, 25, 30, 50, 60]) {
    for (const zoom of [1, 35, 60, 168, 240, 420, 3200]) {
      for (const viewport of [[-50, 330], [300, 350], [1234, 2234], [4000.4, 4500.7], [123456, 124723]]) {
        const args = [143.53, zoom, fps, ...viewport];
        const actual = JSON.parse(JSON.stringify(api.ruler(...args)));
        assert.deepEqual(actual, originalRuler(...args), `ruler ${args.join(', ')}`);
      }
    }
  }
  const hugeProject = api.ruler(100000, 800, 60, 0, 1e9);
  assert.ok(hugeProject.ticks.length <= 16384 && hugeProject.frames.length <= 16384);
}

if (process.argv.includes('--benchmark')) {
  const largeTracks = Array.from({ length: 12 }, (_, index) => ({ id: `track-${index}`, type: 'video' }));
  const largeClips = Array.from({ length: 24000 }, (_, index) => ({
    id: index, tr: largeTracks[index % largeTracks.length].id, start: index / 2, duration: 2,
  }));
  const times = Array.from({ length: 700 }, (_, index) => (index * 101) % 11999);
  const measure = exports => {
    window.miroEngine = exports;
    let operations = 0;
    const readDuration = clip => { operations++; return clip.duration; };
    const start = performance.now();
    for (const time of times) api.plan(largeTracks, largeClips, time, readDuration);
    return { milliseconds: +(performance.now() - start).toFixed(2), durationCalls: operations };
  };
  const fallback = measure(undefined), wasmIndex = measure(wasm);
  assert.equal(wasmIndex.durationCalls, largeClips.length);
  console.log(JSON.stringify({ fallback, wasmIndex, clips: largeClips.length, queries: times.length }));
}
console.log('Timeline browser fallback and Rust/Wasm parity passed.');
