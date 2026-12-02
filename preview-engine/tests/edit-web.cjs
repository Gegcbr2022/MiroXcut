'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const fallbackPath = path.resolve(__dirname, '../target/wasm32-unknown-unknown/release/preview_engine.wasm');
const moduleWithEditing = new WebAssembly.Module(fs.readFileSync(process.argv[2] || fallbackPath));
const imports = {};
for (const item of WebAssembly.Module.imports(moduleWithEditing)) {
  assert.equal(item.kind, 'function');
  (imports[item.module] ??= {})[item.name] = () => { throw new Error(`Unexpected edit import: ${item.name}`); };
}
const window = {};
const context = vm.createContext({ window });
for (const name of ['timeline-engine.js', 'edit-engine.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', name), 'utf8'), context);
}
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const keyframeFunctions = app.slice(app.indexOf('const PROPS='), app.indexOf('// Ключи эффектов'));
const evaluateKeyframe = vm.runInContext(`${keyframeFunctions}\nkfAt`, context);
const { miroEdit: edit, miroTimeline: timeline } = window;
const normalized = value => JSON.parse(JSON.stringify(value));
const duration = clip => clip.freeze ? clip.fd : clip.kind === 'image' ? clip.out - clip.in :
  (clip.out - clip.in) / (clip.speed * (clip.curve ? timeline.curveIntegral(clip.curve, 1) || 1 : 1));
const makeClip = values => ({ id: 'clip', tr: 'main', start: 0, in: 0, out: 4, speed: 1, fd: 2,
  curve: null, kf: { x: [], vol: [] }, ain: { t: 'fade', d: .5 }, aout: { t: 'fade', d: .5 }, ...values });
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6,
  `${message}: ${actual} != ${expected}`);

assert.equal(edit.split(makeClip(), 2, 'video', 4), undefined);
window.miroEngine = new WebAssembly.Instance(moduleWithEditing, imports);

for (const easing of [undefined, 'lin', 'hold', 'in', 'out', 'inout', 'bez', 'ae', 'elastic-io', 'back-in', 'bounce-out', 'cc-easecirc']) {
  const original = makeClip({ start: 2, kf: {
    x: [{ t: .5, v: -95, e: easing, b: [.32, -2, .75, 3] }, { t: 2, v: 55, e: easing }, { t: 3.5, v: 125 }],
    vol: [{ t: 0, v: 20, e: easing }, { t: 4, v: 180 }],
  } });
  for (const cut of [1 / 60, .25, 1.33, 2, 2.268, 3.75, 4 - 1 / 60]) {
    const split = edit.split(original, original.start + cut, 'video', 4, 1, 1 / 60);
    assert.ok(split, `split ${cut}`);
    assert.equal(split.left.aout.t, 'none');
    assert.equal(split.right.ain.t, 'none');
    near(duration(split.left) + duration(split.right), 4, 'total split duration');
    for (let index = 0; index <= 200; index++) {
      const time = index / 50;
      const half = time < cut ? split.left : split.right;
      for (const property of ['x', 'vol']) {
        near(evaluateKeyframe(half.kf[property], time + original.start - half.start, 0),
          evaluateKeyframe(original.kf[property], time, 0), `${easing}/${property} at ${time} cut ${cut}`);
      }
    }
    assert.deepEqual(normalized(edit.splitKeys(original.kf.x, original.start + cut - original.start)),
      normalized([split.left.kf.x, split.right.kf.x]));
  }
}
assert.equal(edit.split(makeClip(), .008, 'video', 4, 1, 1 / 60), null);
assert.equal(edit.split(makeClip(), 4, 'video', 4, 1, 1 / 60), null);

const rampClip = makeClip({ start: 2, in: .275, out: 19.7, speed: 1.75, curve: [[0, .3], [.25, 3], [.7, .1], [1, 2.3]] });
const area = clip => timeline.curveIntegral(clip.curve, 1);
const sampled = (clip, time) => timeline.ramp(clip.curve, clip.in, clip.speed, duration(clip), time - clip.start);
const rampDuration = duration(rampClip);
for (const fraction of [.002, .25, .363, .7, .999]) {
  const time = rampClip.start + fraction * rampDuration;
  const split = edit.split(rampClip, time, 'video', rampDuration, area(rampClip), 1 / 240);
  assert.ok(split && !split.flattenedRamp);
  for (const half of [split.left, split.right]) {
    assert.equal(half.curve[0][0], 0);
    assert.equal(half.curve.at(-1)[0], 1);
    for (let index = 1; index < half.curve.length; index++) assert.ok(half.curve[index - 1][0] < half.curve[index][0]);
  }
  near(duration(split.left), time - rampClip.start, 'left ramp duration');
  near(duration(split.left) + duration(split.right), rampDuration, 'total ramp duration');
  const againAt = split.right.start + duration(split.right) * .5;
  const repeated = edit.split(split.right, againAt, 'video', duration(split.right), area(split.right), 1e-6);
  const halves = [split.left, repeated.left, repeated.right];
  for (let index = 0; index <= 800; index++) {
    const t = rampClip.start + rampDuration * index / 800, half = halves.findLast(half => half.start <= t);
    const [source, rate] = sampled(half, t), [expectedSource, expectedRate] = sampled(rampClip, t);
    near(source, expectedSource, 'source time across split ramp');
    near(rate, expectedRate, 'speed across split ramp');
  }
}

const malformed = makeClip({ curve: [[.1, 1], [.8, 2]] });
const flat = edit.split(malformed, 1.5, 'video', duration(malformed), area(malformed));
assert.ok(flat.flattenedRamp && !flat.left.curve && !flat.right.curve);

const main = { id: 'main', main: true, type: 'video' };
const overlay = { id: 'overlay', type: 'video' };
const locked = { id: 'locked', type: 'video', lock: true };
const audio = { id: 'audio', type: 'audio' };
const tracks = [main, overlay, locked, audio];
const a = makeClip({ id: 'a', start: 0, out: 2 });
const b = makeClip({ id: 'b', start: 2, out: 2 });
const c = makeClip({ id: 'c', start: 1, out: 1, tr: 'overlay' });
const d = makeClip({ id: 'd', start: 1, out: 1, tr: 'locked' });
const layer = { id: 'effect', start: 2 };
const fullLayer = { id: 'full', start: 17, full: true };
const clips = [a, b, c, d];
const trackOf = id => tracks.find(track => track.id === id);

const removals = edit.remove(clips, [layer, fullLayer], [a, d], [fullLayer], clip => trackOf(clip.tr).lock);
assert.deepEqual(Array.from(removals.clips, clip => clip.id), ['b', 'c', 'd']);
assert.deepEqual(Array.from(removals.removedClips, clip => clip.id), ['a']);
assert.deepEqual(Array.from(removals.removedLayers, item => item.id), ['full']);
assert.equal(edit.clipboard([d], [], trackOf), null);
const board = edit.clipboard([b, a, c, d], [layer, fullLayer], trackOf);
assert.equal(board.base, 0);
assert.deepEqual(Array.from(board.cs, item => item.c.id), ['b', 'a', 'c']);
assert.notEqual(board.cs[1].c, a);

const freePaste = edit.paste(clips, tracks, board, 0, false, duration);
assert.deepEqual(normalized(freePaste.clips.map(item => [item.source.c.id, item.start, item.track?.id])),
  [['a', 4, 'main'], ['b', 6, 'main'], ['c', 1, null]]);
assert.deepEqual(normalized(freePaste.layers.map(item => item.start)), [2, 17]);
const magnetPaste = edit.paste(clips, tracks, board, 2, true, duration);
assert.equal(magnetPaste.mainCount, 2);
assert.equal(magnetPaste.compact, true);
near(magnetPaste.clips[0].start, 1.9995, 'first magnetic paste');

assert.deepEqual(normalized(edit.duplicate(a, clips, true, true, duration)), { start: .0005, mode: 'insert' });
assert.deepEqual(normalized(edit.duplicate(a, clips, true, false, duration)), { start: 4, mode: 'append' });
assert.deepEqual(normalized(edit.duplicate(c, [...clips, { ...c, start: 2 }], false, false, duration)), { start: 2, mode: 'newTrack' });

assert.deepEqual(normalized(edit.history(119, 120, 'push')), { index: 119, keep: 120, skip: 1 });
assert.deepEqual(normalized(edit.history(73, 120, 'push')), { index: 74, keep: 74, skip: 0 });
assert.equal(edit.history(2, 3, 'redo').index, 2);
assert.equal(edit.history(2, 3, 'undo').index, 1);
assert.deepEqual(normalized(edit.move(.1, -1, -.05, [1, .2, 5], .25)), { start: 0, groupStarts: [.75, 0, 4.75] });
const anchored = edit.trim({ ...a, in: 1, start: 2, out: 5 }, 'l', .5, 'video', 8, 4, 1, false);
assert.deepEqual(normalized(anchored), { start: 2.5, in: 1.5, out: 5, fd: 2 });
const frozen = makeClip({ start: 3, freeze: true, fd: 2 });
assert.deepEqual(normalized(edit.trim(frozen, 'r', .25, 'video', 8, 2, 1, false)), { start: 3, in: 0, out: 4, fd: 2.25 });
assert.deepEqual(normalized(edit.trim(frozen, 'l', .25, 'video', 8, 2, 1, true)), { start: 3, in: 0, out: 4, fd: 1.75 });
const compacted = [makeClip({ start: 5, out: 3 }), makeClip({ start: 5, out: 1 }), makeClip({ start: 1, out: 2 }), c];
assert.equal(edit.compact(compacted, main.id, duration), true);
assert.deepEqual(compacted.map(clip => clip.start), [2, 5, 0, 1]);

const freezeRipple = edit.freeze(a, 1, clips, true, true, duration, 1 / 30);
assert.ok(freezeRipple.split && freezeRipple.insertAfter);
near(freezeRipple.start, .9998, 'magnetic freeze insertion');
assert.equal(freezeRipple.shifts.length, 0);
assert.equal(freezeRipple.rightStart, null);
const freezeHead = edit.freeze(a, .007, clips, true, false, duration, 1 / 30);
assert.ok(!freezeHead.split && !freezeHead.insertAfter);
assert.equal(freezeHead.start, 0);
near(freezeHead.sourceLocal, .007, 'freeze head source sample');
assert.deepEqual(normalized(freezeHead.shifts.map(item => [item.clip.id, item.start])), [['a', 2], ['b', 4]]);
const freezeEnd = edit.freeze(a, 1.991, clips, true, false, duration, 1 / 30);
assert.ok(!freezeEnd.split && freezeEnd.insertAfter);
assert.equal(freezeEnd.start, 2);
assert.deepEqual(normalized(freezeEnd.shifts.map(item => [item.clip.id, item.start])), [['b', 4]]);
const freezeFree = edit.freeze(a, .5, clips, true, false, duration, 1 / 30);
assert.equal(freezeFree.rightStart, 2.5);
assert.deepEqual(normalized(freezeFree.shifts.map(item => [item.clip.id, item.start])), [['b', 4]]);

const lockedAudio = { id: 'audio-locked', type: 'audio', lock: true };
const busyAudio = { id: 'audio-busy', type: 'audio' };
const audioClip = makeClip({ tr: busyAudio.id });
assert.equal(edit.detach(a, [...clips, audioClip], [main, lockedAudio, busyAudio, audio], duration), audio);
assert.equal(edit.detach(a, [...clips, audioClip], [main, lockedAudio, busyAudio], duration), null);

const leftMain = makeClip({ id: 'left', start: 1, out: 2 });
const rightMain = makeClip({ id: 'right', start: 6, out: 1 });
const inside = makeClip({ id: 'inside', start: 3, out: 1 });
const atBoundary = makeClip({ id: 'tolerance', start: .4995, out: .25 });
const outside = makeClip({ id: 'outside', start: 7.5, out: 1 });
const bounded = { id: 'bounded-effect', start: .5, dur: 7.5 };
const allCompoundClips = [inside, atBoundary, leftMain, rightMain, outside, c, d];
const isLocked = clip => !!trackOf(clip.tr).lock;
const selection = edit.compound(allCompoundClips, [c, rightMain, d, leftMain], [fullLayer, bounded], main.id, duration, isLocked);
assert.equal(selection.start, .5);
assert.equal(selection.end, 8);
assert.deepEqual(Array.from(selection.clips, item => item.source.id), ['c', 'right', 'left', 'inside', 'tolerance']);
assert.equal(selection.clips[0].source, c);
near(selection.clips.at(-1).start, -.0005, 'within old left boundary tolerance');
assert.deepEqual(Array.from(selection.layers, item => [item.source.id, item.start]), [['bounded-effect', 0]]);
assert.equal(edit.compound(allCompoundClips, [d], [bounded], main.id, duration, isLocked), null);
assert.deepEqual(Array.from(edit.compound(allCompoundClips, [c], [bounded], main.id, duration, isLocked).clips,
  item => item.source.id), ['c']);

const parent = makeClip({ start: 10, in: 2, out: 6 });
const partiallyBefore = makeClip({ id: 'partial-left', start: .5, out: 2 });
const partiallyAfter = makeClip({ id: 'partial-right', start: 5.5, out: 2 });
const leftMargin = makeClip({ id: 'left-margin', start: 0, out: 2.001 });
const legacyRightLimit = parent.start + duration(parent) - 1e-3;
const rightMargin = makeClip({ id: 'right-margin', start: legacyRightLimit - (parent.start - parent.in), out: 1 });
const expand = edit.expandCompound(parent, [partiallyAfter, leftMargin, partiallyBefore, rightMargin],
  [{ id: 'after', start: 20 }, { id: 'before', start: .1 }], duration);
assert.deepEqual(Array.from(expand.clips, item => [item.source.id, item.start]), [['partial-right', 13.5], ['partial-left', 8.5]]);
assert.deepEqual(Array.from(expand.layers, item => [item.source.id, item.start]), [['after', 28], ['before', 8.1]]);

console.log('Rust/Wasm editing commands, keyframes, and continuous speed curves passed.');
