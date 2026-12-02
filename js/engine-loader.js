(function () {
  'use strict';

  const engine = {exports: null, ready: null};
  window.miroEngine = engine;

  engine.ready = load().catch(error => {
    console.warn('Rust preview engine unavailable:', error);
    return null;
  });

  async function load() {
    const response = await fetch(new URL('./preview-engine.wasm', document.baseURI));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const imports = {
      miro_gpu: window.miroGpuHost || {},
      miro_canvas: window.miroCanvasHost || {},
    };
    // The Tauri resource host need not set application/wasm when using the byte API.
    const {instance} = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
    engine.exports = instance.exports;
    return engine.exports;
  }
})();
