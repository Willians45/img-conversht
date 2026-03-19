const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  convertImages: (files, options) => {
    const payload = options ? { paths: files, ...options } : files;
    return ipcRenderer.invoke('convert-images', payload);
  },
  onProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('conversion-progress', listener);
    return () => ipcRenderer.removeListener('conversion-progress', listener);
  },
  selectInputPaths: () => ipcRenderer.invoke('select-input-paths'),
  selectInputFolder: () => ipcRenderer.invoke('select-input-folder'),
  selectOutputFolder: () => ipcRenderer.invoke('select-output-folder'),
  openPath: (target) => ipcRenderer.invoke('open-path', target),
});
