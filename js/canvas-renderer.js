'use strict';

(() => {
  const canvasParams = Object.freeze({
    invert: p => [0, p.amount],
    flash: p => [1, p.amount, hex(p.col)],
    strobe: p => [2, p.amount, hex(p.col), p.rate],
    vignette: p => [3, p.amount, p.size],
    letterbox: p => [4, p.amount],
    rgb: p => [5, p.amount, p.angle],
    glitch: p => [6, p.amount, p.slices, p.rate, p.rgb],
    color: p => [7, p.bright, p.contrast, p.sat, p.hue],
    glow: p => [8, p.radius, p.amount, p.thr, p.boost],
    gblur: p => [9, p.radius],
    grain: p => [10, p.amount, p.size],
  });
  const animations = ['none', 'pop', 'zoom', 'shake', 'type'];
  const blendModes = ['difference', 'screen', 'lighter', 'multiply', 'overlay'];
  const hex = value => Number.parseInt(value.slice(1), 16);
  const color = rgb => `#${rgb.toString(16).padStart(6, '0')}`;
  let active;

  // Scratch buffers follow the existing renderer's buffer lifetime and dimensions.
  const source = index => (index === 0 ? active.input : index === 1 ? T1 : T2).c;
  const ctx = index => (index === 0 ? active.output : index === 1 ? T1 : T2).x;

  window.miroCanvasHost = Object.freeze({
    ctx_reset(target) {
      reset(ctx(target));
    },
    draw_canvas(target, input, x, y) {
      ctx(target).drawImage(source(input), x, y);
    },
    draw_slice(target, y, width, height, offset) {
      ctx(target).drawImage(active.input.c, 0, y, width, height, offset, y, width, height);
    },
    fill_rect(target, x, y, width, height, rgb) {
      const c = ctx(target);
      c.fillStyle = color(rgb);
      c.fillRect(x, y, width, height);
    },
    set_alpha(target, alpha) {
      ctx(target).globalAlpha = alpha;
    },
    set_blend(target, mode) {
      ctx(target).globalCompositeOperation = blendModes[mode];
    },
    set_transform(target, scale, x, y) {
      ctx(target).setTransform(scale, 0, 0, scale, x, y);
    },
    set_filter(target, kind, a, b, c, d) {
      switch (kind) {
        case 0:
          ctx(target).filter = `brightness(${a}) contrast(${b}) saturate(${c}) hue-rotate(${d}deg)`;
          break;
        case 1:
          ctx(target).filter = `contrast(${a}) brightness(${b}) blur(${c}px)`;
          break;
        case 2:
          ctx(target).filter = `blur(${a}px)`;
          break;
      }
    },
    fill_vignette(x, y, start, end, alpha, width, height) {
      const c = active.output.x;
      const gradient = c.createRadialGradient(x, y, start, x, y, end);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(1, `rgba(0,0,0,${alpha})`);
      c.fillStyle = gradient;
      c.fillRect(0, 0, width, height);
    },
    fill_grain(index, scale, x, y, width, height) {
      const c = active.output.x;
      const pattern = c.createPattern(gr[index], 'repeat');
      if (pattern.setTransform) pattern.setTransform(new DOMMatrix().scale(scale).translate(x, y));
      c.fillStyle = pattern;
      c.fillRect(0, 0, width, height);
    },
    draw_text(length, x, y, scale, size, stroke, glow) {
      const c = active.output.x;
      const text = active.text.slice(0, length);
      const [font, weight] = FONTS.find(([name]) => name === active.params.font) || FONTS[0];
      c.translate(x, y);
      c.scale(scale, scale);
      c.font = `${weight} ${size}px "${font}",Inter,sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (stroke > 0) {
        c.lineJoin = 'round';
        c.lineWidth = stroke;
        c.strokeStyle = '#000';
        c.strokeText(text, 0, 0);
      }
      if (glow > 0) {
        c.shadowColor = active.params.col;
        c.shadowBlur = glow;
      }
      c.fillStyle = active.params.col;
      c.fillText(text, 0, 0);
    },
    read_transform(progress, address) {
      const {getSample, memory} = active;
      const sample = getSample(progress);
      // Rust reuses a four-value stack buffer for all samples in this draw.
      const components = active.components ||= new Float64Array(memory.buffer, address, 4);
      components[0] = sample.x || 0;
      components[1] = sample.y || 0;
      components[2] = sample.r || 0;
      components[3] = sample.s || 1;
      active.filter = sample.f || 'none';
    },
    draw_transform(x, y, angle, scale, sourceX, sourceY, alpha) {
      const c = active.output.x;
      c.globalAlpha = alpha;
      c.filter = active.filter;
      c.setTransform(1, 0, 0, 1, x, y);
      if (angle) c.rotate(angle);
      c.scale(scale, scale);
      c.drawImage(active.input.c, sourceX, sourceY);
    },
  });

  window.miroRaster = Object.freeze({
    apply(type, input, output, time, mix, params, seed, layer) {
      const engine = window.miroEngine?.exports;
      if (!engine || active) return false;
      if (type === 'text') {
        if (!engine.render_canvas_text || !layer) return false;
        active = {input, output, params, text: String(params.text || '')};
        try {
          return engine.render_canvas_text(W, H, time, mix, seed, layer.start, layer.dur,
            animations.indexOf(params.anim), active.text.length, params.x, params.y,
            params.size, params.stroke, params.glow) === 1;
        } finally {
          active = null;
        }
      }
      if (!engine.render_canvas || !Object.hasOwn(canvasParams, type)) return false;
      const [effect, p0 = 0, p1 = 0, p2 = 0, p3 = 0] = canvasParams[type](params);
      active = {input, output};
      try {
        return engine.render_canvas(effect, W, H, time, mix, seed, p0, p1, p2, p3) === 1;
      } finally {
        active = null;
      }
    },
    transform(input, output, count, getSample, cover) {
      const engine = window.miroEngine?.exports;
      if (!engine?.render_canvas_transform || !engine.memory || active || !Number.isInteger(count) || count < 0) return false;
      active = {input, output, getSample, memory: engine.memory};
      try {
        return engine.render_canvas_transform(W, H, count, cover || 1) === 1;
      } finally {
        active = null;
      }
    },
  });
})();
