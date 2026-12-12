const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tableApi', {
  onLoad: (callback) => {
    ipcRenderer.on('table:load', (_event, data) => {
      callback({
        columns: Array.from(data.columns, String),
        rows: Array.from(data.rows, (row) => Array.from(row, String)),
        name: String(data.name)
      });
    });
  },

  onRequestData: (callback) => {
    ipcRenderer.on('table:request-data', (_event, id) => callback(Number(id)));
  },
  onSaved: (callback) => {
    ipcRenderer.on('table:saved', () => callback());
  },
  sendData: (id, data) => {
    ipcRenderer.send('table:data', {
      id: Number(id),
      columns: Array.from(data.columns, String),
      rows: Array.from(data.rows, (row) => Array.from(row, String))
    });
  },
  reportState: (state) => {
    ipcRenderer.send('table:state', {
      modified: Boolean(state.modified),
      rows: Number(state.rows),
      columns: Number(state.columns)
    });
  }
});