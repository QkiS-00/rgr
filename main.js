const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const tsv = require('./tsv');

const APP_NAME = 'Таблиці';
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const REQUEST_TIMEOUT = 8000;

const FILE_FILTERS = [
  { name: 'Текстові файли (Delimited ASCII)', extensions: ['txt', 'tsv', 'tab'] },
  { name: 'Усі файли', extensions: ['*'] }
];

class TableApp {
  constructor() {
    this.win = null;
    this.filePath = null;    
    this.hasTable = false;  
    this.modified = false;   
    this.pending = new Map(); 
    this.nextId = 1;
    this.forceClose = false;
  }

  start() {
    app.whenReady().then(() => this.createWindow());
    app.on('window-all-closed', () => app.quit());
  }

  createWindow() {
    const preload = path.join(__dirname, 'preload.js');
    if (!fs.existsSync(preload)) {
      throw new Error('Не знайдено файл preload.js поруч з main.js: ' + preload);
    }

    this.win = new BrowserWindow({
      width: 1000,
      height: 650,
      title: APP_NAME,
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.win.webContents.on('will-navigate', (event) => event.preventDefault());
    this.win.on('page-title-updated', (event) => event.preventDefault());
    this.win.on('close', (event) => this.onClose(event));

    ipcMain.on('table:state', (event, state) => this.onState(event, state));
    ipcMain.on('table:data', (event, data) => this.onData(event, data));

    this.createMenu();
    this.updateTitle();
    this.win.loadFile(path.join(__dirname, 'index.html'));
  }

  createMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {
        label: 'Файл',
        submenu: [
          { label: 'Відкрити…', accelerator: 'CmdOrCtrl+O', click: () => this.onOpen() },
          { id: 'save', label: 'Записати', accelerator: 'CmdOrCtrl+S', enabled: false, click: () => this.onSave() },
          { id: 'saveAs', label: 'Записати як…', accelerator: 'CmdOrCtrl+Shift+S', enabled: false, click: () => this.onSaveAs() },
          { type: 'separator' },
          { label: 'Вийти', role: 'quit' }
        ]
      },
      {
        label: 'Довідка',
        submenu: [{ label: 'Про програму', click: () => this.onAbout() }]
      }
    ]));
  }

  isFromPage(event) {
    return Boolean(this.win) && !this.win.isDestroyed() && event.sender === this.win.webContents;
  }

  updateMenu() {
    const menu = Menu.getApplicationMenu();
    if (!menu) return;
    for (const id of ['save', 'saveAs']) {
      const item = menu.getMenuItemById(id);
      if (item) item.enabled = this.hasTable;
    }
  }

  updateTitle() {
    if (!this.win || this.win.isDestroyed()) return;
    let title = APP_NAME;
    if (this.filePath) title += ' — ' + path.basename(this.filePath);
    if (this.modified) title += ' *';
    this.win.setTitle(title);
  }

  showError(title, message) {
    if (!this.win || this.win.isDestroyed()) return;
    dialog.showMessageBox(this.win, { type: 'error', title, message: String(message) });
  }

  onAbout() {
    dialog.showMessageBox(this.win, {
      type: 'info',
      title: 'Про програму',
      message: 'Програма показу таблиць',
      detail: 'Файл → Відкрити…, сортування: права кнопка миші на назві стовпчика, ' +
              'редагування клітинки: подвійний клік.'
    });
  }


  onState(event, state) {
    if (!this.isFromPage(event) || !state || typeof state !== 'object') return;
    this.modified = state.modified === true;
    this.updateTitle();
  }

  onData(event, data) {
    if (!this.isFromPage(event) || !data || typeof data !== 'object') return;
    const request = this.pending.get(data.id);
    if (!request) return;
    this.pending.delete(data.id);
    clearTimeout(request.timer);
    try {
      request.resolve(tsv.normalize(data.columns, data.rows));
    } catch (error) {
      request.reject(error);
    }
  }

  requestData() {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Сторінка не надала дані таблиці'));
      }, REQUEST_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      this.win.webContents.send('table:request-data', id);
    });
  }


  async onOpen() {
    if (!(await this.confirmDiscard())) return;
    try {
      const result = await dialog.showOpenDialog(this.win, {
        title: 'Відкрити таблицю',
        filters: FILE_FILTERS,
        properties: ['openFile']
      });
      if (result.canceled || result.filePaths.length === 0) return;
      await this.loadFile(result.filePaths[0]);
    } catch (error) {
      this.showError('Не вдалося відкрити файл', error.message || error);
    }
  }

  async loadFile(file) {
    try {
      const stat = await fs.promises.stat(file);
      if (!stat.isFile()) throw new Error('Вибрано не файл');
      if (stat.size > MAX_FILE_SIZE) {
        throw new Error('Файл завеликий (максимум ' + (MAX_FILE_SIZE / 1024 / 1024) + ' МБ)');
      }
      const table = tsv.parse(await fs.promises.readFile(file, 'utf8'));

      this.filePath = file;
      this.hasTable = true;
      this.modified = false;
      this.win.webContents.send('table:load', {
        columns: table.columns,
        rows: table.rows,
        name: path.basename(file)
      });
      this.updateMenu();
      this.updateTitle();
    } catch (error) {
      this.showError('Не вдалося відкрити файл', error.message || error);
    }
  }


  async onSave() {
    if (!this.hasTable) return false;
    if (!this.filePath) return this.onSaveAs();
    return this.saveTo(this.filePath);
  }

  async onSaveAs() {
    if (!this.hasTable) return false;
    try {
      const result = await dialog.showSaveDialog(this.win, {
        title: 'Записати таблицю як',
        defaultPath: this.filePath || 'table.txt',
        filters: FILE_FILTERS
      });
      if (result.canceled || !result.filePath) return false;
      return this.saveTo(result.filePath);
    } catch (error) {
      this.showError('Не вдалося записати файл', error.message || error);
      return false;
    }
  }

  async saveTo(file) {
    try {
      const data = await this.requestData();
      await fs.promises.writeFile(file, tsv.serialize(data.columns, data.rows), 'utf8');
      this.filePath = file;
      this.modified = false;
      this.win.webContents.send('table:saved');
      this.updateTitle();
      return true;
    } catch (error) {
      this.showError('Не вдалося записати файл', error.message || error);
      return false;
    }
  }

  async confirmDiscard() {
    if (!this.modified) return true;
    const result = await dialog.showMessageBox(this.win, {
      type: 'question',
      title: 'Незаписані зміни',
      message: 'Таблицю змінено. Записати зміни?',
      buttons: ['Записати', 'Не записувати', 'Скасувати'],
      defaultId: 0,
      cancelId: 2
    });
    if (result.response === 0) return this.onSave();
    return result.response === 1;
  }

  onClose(event) {
    if (this.forceClose || !this.modified) return;
    event.preventDefault();
    this.confirmDiscard().then((proceed) => {
      if (proceed && this.win && !this.win.isDestroyed()) {
        this.forceClose = true;
        this.win.close();
      }
    });
  }
}

new TableApp().start();