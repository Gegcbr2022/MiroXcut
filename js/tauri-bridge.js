'use strict';

// Keep the editor's desktop API shared with Electron during the migration.
(() => {
  const tauri = window.__TAURI__;
  if (!tauri?.core || window.shaker) return;

  const {invoke, convertFileSrc} = tauri.core;
  const chunkSize = 1024 * 1024;
  let saveInProgress = false;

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
    saveFile,
    showInFolder: (path) => invoke('reveal_output', {path}),
    outPick: ({name, ext}) => invoke('choose_output', {name, ext}),
    wOpen: (path) => invoke('open_output', {path}),
    wWrite: writeChunks,
    wPatch: (offset, data) => invoke('patch_chunk', data, {headers: {'x-mxc-offset': String(offset)}}),
    wClose: () => invoke('close_output'),
    wAbort: () => invoke('abort_output'),
  });
})();
