// Browser WebGL bindings for the Rust effect scheduler. Frame pixels stay on the GPU.
(() => {
  const scalars = ['mode', 'k', 'time', 'prog', 'amp', 'wl', 'spd', 'decay', 'ca', 'light', 'ang', 'width', 'rad', 'n', 'lens', 'stc', 'jit'];
  const blocks = [['LA', 4], ['LB', 4], ['LC', 4], ['S', 160]];
  const vectors = [['C', 2], ...blocks];
  let job;
  let contextTexture;
  let scratch = [];
  let textureUploads = 0;
  let shaderPasses = 0;

  function scratchTarget(index, width, height) {
    const gl = GL.g;
    const old = scratch[index];
    if (old?.width === width && old.height === height) return old;
    if (old) {
      gl.deleteFramebuffer(old.framebuffer);
      gl.deleteTexture(old.texture);
    }
    const framebuffer = gl.createFramebuffer();
    const texture = gl.createTexture();
    if (!framebuffer || !texture) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      scratch[index] = null;
      return null;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(texture);
      scratch[index] = null;
      return null;
    }
    const surface = {framebuffer, texture, width, height};
    scratch[index] = surface;
    return surface;
  }

  window.miroGpuHost = {
    begin(width, height, scratchCount) {
      const {c, g:gl, tex} = GL;
      if (contextTexture !== tex) {
        contextTexture = tex;
        scratch = [];
      }
      if (c.width !== width) c.width = width;
      if (c.height !== height) c.height = height;
      gl.viewport(0, 0, width, height);
      for (let index = 1; index <= scratchCount; index++) {
        if (!scratchTarget(index, width, height)) return 0;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.source.c);
      gl.uniform2f(GL.u.R, width, height);
      textureUploads++;
      return 1;
    },

    draw(index, sourceIndex, targetIndex, pointer) {
      const gl = GL.g;
      const input = sourceIndex === 0 ? GL.tex : scratch[sourceIndex].texture;
      const parameters = job.passes[index];
      const at = parameters.atlas ? atlasTex(parameters.atlas) : null;
      const shade = parameters.shade ? atlasTex(parameters.shade) : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetIndex === 0 ? null : scratch[targetIndex].framebuffer);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, at || input);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shade || at || input);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, input);
      const uniforms = new Float32Array(job.engine.memory.buffer, pointer, job.width);
      let offset = 0;
      for (const key of scalars) gl.uniform1f(GL.u[key], uniforms[offset++]);
      gl.uniform2f(GL.u.C, uniforms[offset], uniforms[offset + 1]);
      offset += 2;
      for (const [key, size] of blocks) {
        gl.uniform4fv(GL.u[key], uniforms.subarray(offset, offset + size));
        offset += size;
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      shaderPasses++;
      return 1;
    },
  };

  function draw(source, output, passes) {
    const engine = window.miroEngine?.exports;
    if (!engine?.gpu_render || job || !passes.length || passes.length > engine.gpu_max_passes() || !glInit()) return false;
    const width = engine.gpu_uniform_width();
    const address = engine.gpu_uniforms(passes.length);
    if (!address) return false;
    const uniforms = new Float32Array(engine.memory.buffer, address, passes.length * width);
    for (let index = 0; index < passes.length; index++) {
      const pass = passes[index];
      let offset = index * width;
      for (const key of scalars) {
        if (pass[key] !== undefined) uniforms[offset] = pass[key];
        offset++;
      }
      for (const [key, size] of vectors) {
        const values = pass[key];
        if (values) for (let i = 0; i < Math.min(size, values.length); i++) uniforms[offset + i] = values[i];
        offset += size;
      }
    }
    job = {source, passes, engine, width};
    try {
      if (!engine.gpu_render(source.c.width, source.c.height, passes.length)) return false;
      if (GL.g.isContextLost()) return false;
      reset(output.x);
      output.x.drawImage(GL.c, 0, 0);
      return true;
    } catch (error) {
      console.warn('Rust GPU pass unavailable:', error);
      return false;
    } finally {
      GL.g.bindFramebuffer(GL.g.FRAMEBUFFER, null);
      job = null;
    }
  }

  window.miroGpu = {
    draw,
    batchLimit: () => window.miroEngine?.exports?.gpu_max_passes?.() ?? 0,
    stats: () => ({textureUploads, shaderPasses}),
  };
})();
