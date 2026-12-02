(() => {
  'use strict';

  const recordWidth = 3;
  const maxRulerMarks = 16384;
  const emptyIndices = new Uint32Array();
  const envelopeIds = new Map([['soft', 1], ['hit', 2], ['fade', 3], ['rise', 4]]);
  let engine;
  let disabledEngine;
  let snapshots = new WeakMap();
  let layerSnapshots = new WeakMap();
  let curveSnapshots = new WeakMap();
  let snapshotCount = 0;

  function resetSnapshots() {
    snapshots = new WeakMap();
    layerSnapshots = new WeakMap();
    curveSnapshots = new WeakMap();
    snapshotCount = 0;
  }

  function currentEngine() {
    const available = window.miroEngine?.exports;
    if (available !== engine) {
      engine = available;
      resetSnapshots();
    }
    return engine !== disabledEngine && typeof engine?.timeline_query === 'function' ? engine : null;
  }

  function disable(wasm) {
    disabledEngine = wasm;
    resetSnapshots();
  }

  function queryIndices(wasm, handle, time, mode) {
    if (!handle) return null;
    const count = wasm.timeline_query(handle, time, mode);
    if (count < 0) return null;
    if (count === 0) return emptyIndices;
    return new Uint32Array(wasm.memory.buffer, wasm.timeline_output() >>> 0, count);
  }

  function buildSnapshot(wasm, tracks, clips, durationOf) {
    const snapshot = { tracks, size: clips.length, durationOf, handle: 0, visible: new Map() };
    for (let rank = 0; rank < tracks.length; rank++) {
      const track = tracks[rank];
      if (track.type !== 'video' || track.hide) continue;
      // Old project data with duplicate visible track IDs uses the original compositor.
      if (snapshot.visible.has(track.id)) return snapshot;
      snapshot.visible.set(track.id, { track, rank });
    }

    const pointer = wasm.timeline_input(clips.length) >>> 0;
    if (!pointer) return snapshot;
    const records = new Float64Array(wasm.memory.buffer, pointer, clips.length * recordWidth);
    for (let index = 0; index < clips.length; index++) {
      const clip = clips[index], offset = index * recordWidth;
      records[offset] = clip.start;
      records[offset + 1] = clip.start + durationOf(clip);
      records[offset + 2] = snapshot.visible.get(clip.tr)?.rank ?? -1;
    }
    snapshot.handle = wasm.timeline_commit();
    if (snapshot.handle) snapshotCount++;
    return snapshot;
  }

  function select(tracks, clips, time, durationOf, visual) {
    if (!clips.length) return [];
    const wasm = currentEngine();
    if (!wasm) return null;

    try {
      let snapshot = snapshots.get(clips);
      if (!snapshot || snapshot.tracks !== tracks || snapshot.size !== clips.length || snapshot.durationOf !== durationOf) {
        snapshot = buildSnapshot(wasm, tracks, clips, durationOf);
        snapshots.set(clips, snapshot);
      }
      const indices = queryIndices(wasm, snapshot.handle, time, visual ? 0 : 1);
      if (!indices) return null;
      const selected = new Array(indices.length);
      for (let index = 0; index < indices.length; index++) {
        const clip = clips[indices[index]];
        selected[index] = visual ? [clip, snapshot.visible.get(clip.tr).track] : clip;
      }
      return selected;
    } catch {
      disable(wasm);
      return null;
    }
  }

  function plan(tracks, clips, time, durationOf) {
    const selected = select(tracks, clips, time, durationOf, true);
    if (selected) return selected;

    const fallback = [];
    for (const track of tracks) {
      if (track.type !== 'video' || track.hide) continue;
      for (const clip of clips) {
        if (clip.tr === track.id && time >= clip.start && time < clip.start + durationOf(clip)) {
          fallback.push([clip, track]);
        }
      }
    }
    return fallback;
  }

  function sync(tracks, clips, time, durationOf) {
    return select(tracks, clips, time, durationOf, false)
      ?? clips.filter(clip => !(time < clip.start - .8 || time >= clip.start + durationOf(clip)));
  }

  function layerOrder(layer) {
    return Number.isFinite(layer.row) ? layer.row : 1e9;
  }

  function eligible(layer, time, duration) {
    if (!layer.on) return false;
    if (layer.pv) return true;
    if (layer.full) return time >= 0 && time <= duration;
    const position = (time - layer.start) / layer.dur;
    return position >= 0 && position <= 1;
  }

  function buildLayerSnapshot(wasm, layers, duration) {
    const snapshot = { size: layers.length, duration, handle: 0 };
    const pointer = wasm.timeline_input(layers.length) >>> 0;
    if (!pointer) return snapshot;
    const records = new Float64Array(wasm.memory.buffer, pointer, layers.length * recordWidth);
    const order = layers.map((layer, index) => index);
    order.sort((a, b) => layerOrder(layers[a]) - layerOrder(layers[b]));
    for (let rank = 0; rank < order.length; rank++) {
      const index = order[rank], layer = layers[index], offset = index * recordWidth;
      const end = layer.full ? duration : layer.start + layer.dur;
      records[offset] = layer.pv ? -Number.MAX_VALUE : layer.full ? 0 : layer.start;
      // Widen the index bound for rounding in (time - start) / duration.
      records[offset + 1] = layer.pv ? Number.MAX_VALUE : end + Number.EPSILON * Math.max(1, Math.abs(end));
      records[offset + 2] = layer.on ? rank : -1;
    }
    snapshot.handle = wasm.timeline_commit();
    if (snapshot.handle) snapshotCount++;
    return snapshot;
  }

  function effects(layers, time, duration) {
    if (!layers.length) return [];
    const wasm = currentEngine();
    if (wasm) {
      try {
        let snapshot = layerSnapshots.get(layers);
        if (!snapshot || snapshot.size !== layers.length || snapshot.duration !== duration) {
          snapshot = buildLayerSnapshot(wasm, layers, duration);
          layerSnapshots.set(layers, snapshot);
        }
        const indices = queryIndices(wasm, snapshot.handle, time, 2);
        if (indices) {
          const selected = [];
          for (const index of indices) {
            const layer = layers[index];
            if (eligible(layer, time, duration)) selected.push(layer);
          }
          return selected;
        }
      } catch {
        disable(wasm);
      }
    }
    return layers.filter(layer => eligible(layer, time, duration)).sort((a, b) => layerOrder(a) - layerOrder(b));
  }

  function envelope(name, u) {
    const wasm = currentEngine();
    if (typeof wasm?.timeline_envelope === 'function') return wasm.timeline_envelope(envelopeIds.get(name) ?? 0, u);
    if (u < 0 || u > 1) return 0;
    switch (name) {
      case 'soft': return 1 - u * u;
      case 'hit': return u < .04 ? 1 : (1 - (u - .04) / .96) ** 2;
      case 'fade': return Math.min(1, u / .25, (1 - u) / .25);
      case 'rise': return u * u;
      default: return 1;
    }
  }

  function frame(time, fps) {
    return currentEngine()?.timeline_frame?.(time, fps) ?? Math.floor(time * fps + 1e-6);
  }

  function lastFrame(duration, fps) {
    return currentEngine()?.timeline_last_frame?.(duration, fps)
      ?? Math.max(0, Math.ceil(duration * fps - 1e-6) - 1) / fps;
  }

  function fallbackRuler(duration, pps, fps, left, right) {
    const ticks = [], frames = [];
    if (![duration, pps, fps, left, right].every(Number.isFinite)
      || duration < 0 || pps <= 0 || fps <= 0 || left > right || right < 0) return { ticks, frames };

    const firstFrame = 1 / fps;
    const step = [firstFrame, 2 / fps, 5 / fps, 10 / fps, .5, 1, 2, 5, 10, 30, 60]
      .find(candidate => candidate * pps >= 42) || 60;
    const bounds = (spacing, maximum) => {
      const first = Math.max(0, Math.floor(left / spacing));
      const last = Math.min(Math.ceil(right / spacing), maximum);
      return [first, Math.min(maxRulerMarks, last - first + 1)];
    };
    const within = time => time * pps >= left && time * pps <= right;
    const end = duration + 9;
    const [firstTick, ticksToCheck] = bounds(step * pps, Math.ceil(end / step));
    for (let offset = 0; offset < ticksToCheck; offset++) {
      const time = (firstTick + offset) * step;
      if (within(time)) ticks.push([time, Math.abs(time - Math.round(time)) < 1e-6]);
    }

    if (pps / fps >= 7 && step > firstFrame) {
      const [firstSubdivision, subdivisionsToCheck] = bounds(pps / fps, Math.ceil(end * fps));
      for (let offset = 0; offset < subdivisionsToCheck; offset++) {
        const time = (firstSubdivision + offset) / fps, position = time / step;
        if (within(time) && Math.abs(position - Math.round(position)) >= 1e-6) frames.push(time);
      }
    }
    return { ticks, frames };
  }

  function ruler(duration, pps, fps, left, right) {
    const wasm = currentEngine();
    if (typeof wasm?.timeline_ruler === 'function') {
      try {
        const count = wasm.timeline_ruler(duration, pps, fps, left, right);
        const frameCount = wasm.timeline_ruler_frame_count();
        const tickData = new Float64Array(wasm.memory.buffer, wasm.timeline_ruler_ticks() >>> 0, count * 2);
        const frameData = new Float64Array(wasm.memory.buffer, wasm.timeline_ruler_frames() >>> 0, frameCount);
        const ticks = Array.from({ length: count }, (_, index) => [tickData[index * 2], tickData[index * 2 + 1] !== 0]);
        return { ticks, frames: Array.from(frameData) };
      } catch {
        disable(wasm);
      }
    }
    return fallbackRuler(duration, pps, fps, left, right);
  }

  function curveHandle(wasm, curve) {
    if (typeof wasm?.timeline_curve_input !== 'function') return 0;
    try {
      const saved = curveSnapshots.get(curve);
      if (saved?.points.length === curve.length * 2 && curve.every((point, index) =>
        point[0] === saved.points[index * 2] && point[1] === saved.points[index * 2 + 1])) return saved.handle;

      const pointer = wasm.timeline_curve_input(curve.length) >>> 0;
      if (!pointer) return 0;
      const points = new Float64Array(wasm.memory.buffer, pointer, curve.length * 2);
      for (let index = 0; index < curve.length; index++) {
        points[index * 2] = curve[index][0];
        points[index * 2 + 1] = curve[index][1];
      }
      const copy = points.slice();
      const handle = wasm.timeline_curve_commit(saved?.handle ?? 0);
      if (handle) {
        if (!saved) snapshotCount++;
        curveSnapshots.set(curve, { points: copy, handle });
      }
      return handle;
    } catch {
      disable(wasm);
      return 0;
    }
  }

  function sampleBetween(left, right, time) {
    return left[1] + (right[1] - left[1]) * (time - left[0]) / ((right[0] - left[0]) || 1);
  }

  function fallbackIntegral(curve, time) {
    let area = 0;
    for (let index = 1; index < curve.length; index++) {
      const left = curve[index - 1], right = curve[index];
      if (time <= left[0]) break;
      const end = Math.min(time, right[0]);
      area += (end - left[0]) * (left[1] + sampleBetween(left, right, end)) / 2;
    }
    return area;
  }

  function fallbackRate(curve, time) {
    if (time <= curve[0][0]) return curve[0][1];
    for (let index = 1; index < curve.length; index++) {
      if (time <= curve[index][0]) return sampleBetween(curve[index - 1], curve[index], time);
    }
    return curve.at(-1)[1];
  }

  function curveIntegral(curve, progress) {
    const wasm = currentEngine(), handle = curveHandle(wasm, curve);
    return handle ? wasm.timeline_curve_integral(handle, progress) : fallbackIntegral(curve, progress);
  }

  function curveRate(curve, progress) {
    const wasm = currentEngine(), handle = curveHandle(wasm, curve);
    return handle ? wasm.timeline_curve_rate(handle, progress) : fallbackRate(curve, progress);
  }

  function ramp(curve, sourceIn, speed, duration, localTime) {
    const wasm = currentEngine(), handle = curveHandle(wasm, curve);
    if (handle) {
      const pointer = wasm.timeline_ramp(handle, sourceIn, speed, duration, localTime) >>> 0;
      if (pointer) {
        const result = new Float64Array(wasm.memory.buffer, pointer, 2);
        return [result[0], result[1]];
      }
    }
    const progress = Math.max(0, Math.min(1, localTime / duration));
    return [sourceIn + speed * duration * fallbackIntegral(curve, progress), speed * fallbackRate(curve, progress)];
  }

  function invalidate() {
    const wasm = currentEngine();
    if (wasm && snapshotCount) wasm.timeline_reset();
    resetSnapshots();
  }

  window.miroTimeline = { plan, sync, effects, envelope, frame, lastFrame, ruler, curveIntegral, curveRate, ramp, invalidate };
})();
