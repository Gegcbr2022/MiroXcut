'use strict';

// Native operations used by the desktop editor.
(() => {
  const tauri = window.__TAURI__;
  if (!tauri?.core || window.shaker) return;

  const {invoke, convertFileSrc} = tauri.core;
  const chunkSize = 1024 * 1024;
  const littleEndian = new Uint16Array(new Uint8Array([1, 0]).buffer)[0] === 1;
  let saveInProgress = false;
  let frameChannel = null;

  function resetFrameChannel() {
    frameChannel?.controller.abort();
    frameChannel = null;
  }

  async function startNativeVideo() {
    resetFrameChannel();
    const channel = {controller: new AbortController(), url: null};
    frameChannel = channel;
    const result = await invoke('native_export_start_video');
    if (frameChannel !== channel) return result;

    // Decide on the transport before the first write. A failed POST must never be retried.
    const timer = setTimeout(() => channel.controller.abort(), 1500);
    try {
      const url = convertFileSrc('frame', 'miroframes');
      const response = await fetch(url, {credentials: 'omit', cache: 'no-store', signal: channel.controller.signal});
      if (response.ok && response.headers.get('content-type')?.startsWith('text/plain')) {
        const token = /^miroframes-v1:(\d{1,20})$/.exec((await response.text()).trim());
        if (token && frameChannel === channel && !channel.controller.signal.aborted) {
          channel.url = `${url}?job=${encodeURIComponent(token[1])}`;
        }
      }
    } catch {
      // On WebViews without this custom protocol, use the Tauri command instead.
    } finally {
      clearTimeout(timer);
    }
    return result;
  }

  async function sendNativeVideoFrame(pixels) {
    const channel = frameChannel;
    if (!channel?.url) return invoke('native_export_frame', pixels);
    const response = await fetch(channel.url, {
      method: 'POST', body: pixels, credentials: 'omit', signal: channel.controller.signal,
    });
    if (!response.ok) {
      throw new Error((await response.text()).trim() || `Не удалось передать кадр (${response.status})`);
    }
  }

  function resetFramesAndInvoke(command, data) {
    resetFrameChannel();
    return invoke(command, data);
  }

  async function analyzeAudio(path) {
    const response = await invoke('analyze_audio', {path});
    const bytes = response instanceof ArrayBuffer ? new Uint8Array(response)
      : ArrayBuffer.isView(response) ? new Uint8Array(response.buffer, response.byteOffset, response.byteLength)
      : Array.isArray(response) ? Uint8Array.from(response) : null;
    if (!bytes || bytes.byteLength < 16) throw new Error('Invalid waveform response');

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = view.getUint32(0);
    const status = view.getUint32(4, true);
    const n = view.getUint32(8, true);
    const mx = view.getFloat32(12, true);
    if (magic !== 0x4d584131 || bytes.byteLength !== 16 + n * 8) {
      throw new Error('Invalid waveform response');
    }
    if (status === 0 && n === 0 && mx === 0) return false;
    if (status !== 1 || n === 0 || !Number.isFinite(mx) || mx <= 0) {
      throw new Error('Invalid waveform response');
    }

    // Use views of the received buffer on little-endian platforms, avoiding a second copy.
    const offset = bytes.byteOffset + 16;
    const values = littleEndian && offset % 4 === 0
      ? new Float32Array(bytes.buffer, offset, n * 2)
      : Float32Array.from({length: n * 2}, (_, index) => view.getFloat32(16 + index * 4, true));
    return {peaks: values.subarray(0, n), fl: values.subarray(n), n, mx};
  }

  async function writeChunks(data) {
    let firstOffset;
    for (let cursor = 0; cursor < data.byteLength; cursor += chunkSize) {
      const part = data.slice(cursor, cursor + chunkSize);
      const offset = await invoke('write_chunk', part);
      if (firstOffset === undefined) firstOffset = offset;
    }
    return firstOffset;
  }

  async function saveFile(name, ext, data) {
    if (saveInProgress) throw new Error('Дождись завершения текущего сохранения');
    saveInProgress = true;
    let opened = false;
    try {
      const chosen = await invoke('choose_output', {name, ext});
      if (!chosen?.ok) return chosen;
      const result = await invoke('open_output', {path: chosen.path});
      if (!result?.ok) throw new Error(result?.error || 'Не удалось открыть файл для записи');
      opened = true;

      // Blob slices avoid copying the complete encoded video into one IPC message.
      if (data instanceof Blob) {
        for (let cursor = 0; cursor < data.size; cursor += chunkSize) {
          const part = await data.slice(cursor, cursor + chunkSize).arrayBuffer();
          await invoke('write_chunk', part);
        }
      } else {
        await writeChunks(data);
      }

      const finalized = await invoke('close_output');
      if (!finalized?.ok) throw new Error('Не удалось сохранить файл');
      opened = false;
      return finalized;
    } finally {
      if (opened) await invoke('abort_output').catch(() => {});
      saveInProgress = false;
    }
  }

  window.shaker = Object.freeze({
    isApp: true,
    runtime: 'tauri',
    acceptsBlob: true,
    openMedia: () => invoke('open_media'),
    onMediaDropped: (listener) => tauri.event.listen('miroxcut:media-dropped', ({payload}) => listener(payload)),
    onFileDrag: (listener) => tauri.webview.getCurrentWebview().onDragDropEvent(({payload}) => listener(payload.type)),
    mediaUrl: (path) => convertFileSrc(path),
    analyzeAudio,
    saveFile,
    showInFolder: (path) => invoke('reveal_output', {path}),
    outPick: ({name, ext}) => invoke('choose_output', {name, ext}),
    wOpen: (path) => invoke('open_output', {path}),
    wWrite: writeChunks,
    wPatch: (offset, data) => invoke('patch_chunk', data, {headers: {'x-mxc-offset': String(offset)}}),
    wClose: () => invoke('close_output'),
    wAbort: () => invoke('abort_output'),
    nativeExportStatus: () => invoke('native_export_status'),
    onNativeExportProgress: (listener) => tauri.event.listen('miroxcut:native-export-progress', ({payload}) => listener(payload.fraction)),
    nativeExportDirect: (options) => resetFramesAndInvoke('native_export_direct', options),
    nativeExportBegin: (options) => resetFramesAndInvoke('native_export_begin', options),
    nativeExportAudio: (block) => invoke('native_export_audio', block),
    nativeExportStartVideo: startNativeVideo,
    nativeExportFrame: sendNativeVideoFrame,
    nativeExportFinish: () => resetFramesAndInvoke('native_export_finish'),
    nativeExportCancel: () => resetFramesAndInvoke('native_export_cancel'),
  });
})();
