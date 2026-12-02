(() => {
  'use strict';

  const basicEasing = new Map([['lin', 1], ['hold', 2], ['in', 3], ['out', 4], ['inout', 5]]);
  const easingFamilies = ['sine', 'quad', 'cubic', 'quart', 'quint', 'expo', 'circ', 'back', 'elastic', 'bounce'];
  const easingDirection = ['in', 'out', 'io'];
  const namedCurves = new Map([
    ['ae', [.33, 0, .67, 1]], ['strong', [.8, 0, .2, 1]], ['ramp', [.9, 0, .1, 1]],
    ['rampin', [.85, 0, 1, 1]], ['rampout', [0, 0, .15, 1]], ['css', [.25, .1, .25, 1]],
    ['snap', [.7, -.4, .3, 1.4]],
  ]);
  const presets = new Map([
    ['cc-none', 'lin'], ['cc-lin', 'lin'], ['cc-smooth', 'sine-in'], ['cc-quadin', 'quad-in'],
    ['cc-cubin', 'cubic-in'], ['cc-out', 'sine-out'], ['cc-quadout', 'quad-out'], ['cc-cubout', 'cubic-out'],
    ['cc-ease', 'sine-io'], ['cc-easequad', 'quad-io'], ['cc-easecub', 'cubic-io'], ['cc-easecirc', 'circ-io'],
    ['cc-backin', 'back-in'], ['cc-popup', 'back-out'],
  ]);
  const clone = object => JSON.parse(JSON.stringify(object));
  let disabled;

  function command(operation, values) {
    const wasm = window.miroEngine?.exports;
    if (wasm === disabled || typeof wasm?.edit_input !== 'function') return undefined;
    try {
      const input = wasm.edit_input(values.length) >>> 0;
      if (!input) return undefined;
      new Float64Array(wasm.memory.buffer, input, values.length).set(values);
      const length = wasm.edit_run(operation);
      if (length === -2) return null;
      if (length < 0) return undefined;
      return new Float64Array(wasm.memory.buffer, wasm.edit_output() >>> 0, length);
    } catch {
      disabled = wasm;
      return undefined;
    }
  }

  function keyInput(values, keys) {
    values.push(keys.length);
    for (const key of keys) {
      const easing = presets.get(key.e) ?? key.e;
      const control = easing === 'bez' ? key.b ?? namedCurves.get('ae') : namedCurves.get(easing);
      let code = control ? 6 : basicEasing.get(easing) ?? 0;
      if (!code && easing) {
        const [family, direction] = easing.split('-');
        const fi = easingFamilies.indexOf(family), di = easingDirection.indexOf(direction);
        if (fi >= 0 && di >= 0) code = 10 + 3 * fi + di;
      }
      values.push(key.t, key.v, code, +!!key.phase, ...(key.phase ?? [0, 0, 0]),
        ...(control ?? [0, 0, 0, 0]), +!!key.sampled);
    }
  }

  function keyOutput(values, offset, keys) {
    const leftLength = values[offset++], rightLength = values[offset++];
    const read = length => {
      const result = [];
      for (let index = 0; index < length; index++) {
        const origin = values[offset++], time = values[offset++], value = values[offset++];
        const hasPhase = values[offset++], from = values[offset++], to = values[offset++], amplitude = values[offset++];
        const sampled = values[offset++];
        const item = origin < 0 ? {} : { ...keys[origin] };
        item.t = time;
        item.v = value;
        if (item.b) item.b = item.b.slice();
        if (hasPhase) item.phase = [from, to, amplitude];
        else delete item.phase;
        if (sampled) item.sampled = true;
        else delete item.sampled;
        result.push(item);
      }
      return result;
    };
    const left = read(leftLength), right = read(rightLength);
    return { left, right, offset };
  }

  function splitKeys(keys, cut) {
    const values = [cut];
    keyInput(values, keys);
    const result = command(4, values);
    if (!result) return undefined;
    const { left, right } = keyOutput(result, 0, keys);
    return [left, right];
  }

  function split(clip, at, kind, duration, curveAverage = 1, frameDuration = .03) {
    const curve = clip.curve ?? [];
    const values = [clip.start, clip.in, clip.out, clip.speed, +!!clip.freeze, clip.fd, at,
      +(kind === 'image'), duration, curveAverage, frameDuration, curve.length];
    for (const [time, speed] of curve) values.push(time, speed);
    const properties = Object.entries(clip.kf);
    for (const [, keys] of properties) keyInput(values, keys);
    const result = command(0, values);
    if (result == null) return result;

    const left = { ...clip, out: result[0], fd: result[3], speed: result[5], aout: { t: 'none', d: .5 }, kf: {} };
    const right = Object.assign(clone(clip), {
      start: at, in: result[1], out: result[2], fd: result[4], speed: result[5], ain: { t: 'none', d: .5 }, kf: {},
    });
    const flattenedRamp = !!result[6], leftCurveLength = result[7], rightCurveLength = result[8];
    let offset = 9;
    if (leftCurveLength) {
      const curvePoints = count => {
        const points = [];
        for (let index = 0; index < count; index++) points.push([result[offset++], result[offset++]]);
        return points;
      };
      left.curve = curvePoints(leftCurveLength);
      right.curve = curvePoints(rightCurveLength);
    } else if (flattenedRamp) {
      left.curve = right.curve = null;
      left.cvn = right.cvn = '';
    }

    for (const [property, keys] of properties) {
      const parsed = keyOutput(result, offset, keys);
      left.kf[property] = parsed.left;
      right.kf[property] = parsed.right;
      offset = parsed.offset;
    }
    return { left, right, flattenedRamp };
  }

  function compact(clips, mainTrackId, durationOf) {
    const main = [], values = [];
    for (const clip of clips) {
      if (clip.tr !== mainTrackId) continue;
      main.push(clip);
      values.push(clip.start, durationOf(clip));
    }
    const result = command(1, values);
    if (!result) return undefined;
    main.forEach((clip, index) => { clip.start = result[index]; });
    return true;
  }

  function trim(original, edge, delta, kind, mediaDuration, originalDuration, effectiveSpeed, ripple) {
    const result = command(2, [original.start, original.in, original.out, original.fd, +!!original.freeze,
      +(kind === 'image'), +(edge === 'l'), delta, mediaDuration || original.out, originalDuration, effectiveSpeed, +!!ripple]);
    if (!result) return undefined;
    return { start: result[0], in: result[1], out: result[2], fd: result[3] };
  }

  function move(rawStart, snappedStart, snappedEndStart, groupStarts = [], groupBase = rawStart) {
    const result = command(3, [rawStart, snappedStart, snappedEndStart, groupBase, ...groupStarts]);
    if (!result) return undefined;
    return { start: result[0], groupStarts: Array.from(result.subarray(1)) };
  }

  function remove(clips, layers, selectedClips, selectedLayers, isLocked) {
    const clipSet = new Set(selectedClips), layerSet = new Set(selectedLayers), values = [];
    for (const clip of clips) values.push(+clipSet.has(clip), +!!isLocked(clip));
    for (const layer of layers) values.push(+layerSet.has(layer), 0);
    const result = command(5, values);
    if (!result) return undefined;
    const keptClips = [], keptLayers = [], removedClips = [], removedLayers = [];
    clips.forEach((item, index) => (result[index] ? removedClips : keptClips).push(item));
    layers.forEach((item, index) => (result[index + clips.length] ? removedLayers : keptLayers).push(item));
    return { clips: keptClips, layers: keptLayers, removedClips, removedLayers };
  }

  function clipboard(clips, layers, trackOf) {
    const tracks = clips.map(clip => trackOf(clip.tr)), values = [];
    clips.forEach((clip, index) => values.push(clip.start, +(!!tracks[index] && !tracks[index].lock)));
    for (const layer of layers) values.push(layer.full ? 0 : layer.start, 1);
    const result = command(6, values);
    if (result == null) return result;
    const board = { base: result[0], cs: [], ls: [] };
    for (const index of result.subarray(1)) {
      if (index < clips.length) {
        const clip = clips[index], track = tracks[index];
        board.cs.push({ c: clone(clip), main: !!track.main, type: track.type, tr: clip.tr });
      } else {
        board.ls.push(clone(layers[index - clips.length]));
      }
    }
    return board;
  }

  function paste(clips, tracks, board, at, magnet, durationOf) {
    const trackIndices = new Map();
    tracks.forEach((track, index) => { if (!trackIndices.has(track.id)) trackIndices.set(track.id, index); });
    const values = [at, board.base, +!!magnet, tracks.findIndex(track => track.main),
      tracks.length, clips.length, board.cs.length, board.ls.length];
    for (const track of tracks) values.push(+(track.type === 'audio'), +!!track.lock);
    for (const clip of clips) values.push(trackIndices.get(clip.tr) ?? -1, clip.start, durationOf(clip));
    for (const item of board.cs) {
      values.push(trackIndices.get(item.tr) ?? -1, item.c.start, durationOf(item.c), +(item.type === 'audio'), +!!item.main);
    }
    for (const layer of board.ls) values.push(layer.start ?? 0, +!!layer.full);
    const result = command(7, values);
    if (!result) return undefined;
    const compact = !!result[0], mainCount = result[1];
    const layerPlans = board.ls.map((source, index) => ({ source, start: result[index + 2] }));
    const clipPlans = [];
    for (let index = 2 + board.ls.length; index < result.length; index += 3) {
      const source = board.cs[result[index]], start = result[index + 1], track = tracks[result[index + 2]] ?? null;
      clipPlans.push({ source, start, track });
    }
    return { layers: layerPlans, clips: clipPlans, compact, mainCount };
  }

  function duplicate(clip, clips, isMain, magnet, durationOf) {
    const values = [clip.start, durationOf(clip), +!!isMain, +!!magnet];
    for (const item of clips) {
      if (item.tr === clip.tr) values.push(item.start, durationOf(item));
    }
    const result = command(8, values);
    if (!result) return undefined;
    return { start: result[0], mode: ['append', 'insert', 'newTrack'][result[1]] };
  }

  function history(index, length, action, limit = 120) {
    const actionId = ['push', 'undo', 'redo'].indexOf(action);
    if (actionId < 0) return undefined;
    const result = command(9, [index, length, actionId, limit]);
    if (!result) return undefined;
    return { index: result[0], keep: result[1], skip: result[2] };
  }

  function freeze(clip, at, clips, isMain, magnet, durationOf, frameDuration = .03) {
    const values = [clips.indexOf(clip), clip.start, durationOf(clip), at, +!!isMain, +!!magnet, frameDuration];
    clips.forEach((item, index) => { if (item.tr === clip.tr) values.push(index, item.start); });
    const result = command(10, values);
    if (!result) return undefined;
    const split = !!result[0], insertAfter = !!result[1], start = result[2], sourceLocal = result[3];
    const shifts = [];
    for (let index = 5; index < result.length; index += 2) shifts.push({ clip: clips[result[index]], start: result[index + 1] });
    return { split, insertAfter, start, sourceLocal, shifts, rightStart: split && !(isMain && magnet) ? result[4] : null };
  }

  function detach(clip, clips, tracks, durationOf) {
    const indices = new Map();
    tracks.forEach((track, index) => { if (!indices.has(track.id)) indices.set(track.id, index); });
    const values = [clip.start, durationOf(clip), tracks.length, clips.length];
    for (const track of tracks) values.push(+(track.type === 'audio'), +!!track.lock);
    for (const item of clips) values.push(indices.get(item.tr) ?? -1, item.start, durationOf(item));
    const result = command(11, values);
    if (!result) return undefined;
    return tracks[result[0]] ?? null;
  }

  function compound(allClips, selectedClips, selectedLayers, mainTrackId, durationOf, isLocked) {
    const indices = new Map(allClips.map((clip, index) => [clip, index]));
    const values = [allClips.length, selectedClips.length, selectedLayers.length];
    for (const clip of allClips) {
      values.push(clip.start, durationOf(clip), +(mainTrackId != null && clip.tr === mainTrackId));
    }
    for (const clip of selectedClips) values.push(indices.get(clip) ?? -1, +!!isLocked(clip));
    for (const layer of selectedLayers) {
      if (layer.full) values.push(0, 0, 1);
      else values.push(layer.start, layer.dur, 0);
    }
    const result = command(12, values);
    if (result == null) return result;

    const start = result[0], end = result[1], clipCount = result[2];
    const clips = [], layers = [];
    let offset = 3;
    for (let index = 0; index < clipCount; index++) {
      clips.push({ source: allClips[result[offset++]], start: result[offset++] });
    }
    while (offset < result.length) {
      layers.push({ source: selectedLayers[result[offset++]], start: result[offset++] });
    }
    return { start, end, clips, layers };
  }

  function expandCompound(clip, localClips, localLayers, durationOf) {
    const values = [clip.start, clip.in, durationOf(clip), localClips.length, localLayers.length];
    for (const source of localClips) values.push(source.start, durationOf(source));
    for (const source of localLayers) values.push(source.start);
    const result = command(13, values);
    if (!result) return undefined;

    const clips = [];
    let offset = 1;
    for (let index = 0; index < result[0]; index++) {
      clips.push({ source: localClips[result[offset++]], start: result[offset++] });
    }
    const layers = localLayers.map((source, index) => ({ source, start: result[offset + index] }));
    return { clips, layers };
  }

  window.miroEdit = { split, splitKeys, compact, trim, move, remove, clipboard, paste, duplicate, history, freeze, detach, compound, expandCompound };
})();
