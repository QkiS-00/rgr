export const ROW_NUMBER_COLUMN = -1;

const ROW_HEIGHT = 24;
const BUFFER_ROWS = 12;
const MIN_COLUMN_WIDTH = 70;
const MAX_COLUMN_WIDTH = 420;
const SAMPLE_ROWS = 400;
const FONT = '13px sans-serif';

function cleanCell(value) {
  return String(value).replace(/[\t\r\n]+/g, ' ');
}

export class TableViewClass {
  constructor(container) {
    this.container = container;
    this.columns = [];
    this.rows = [];
    this.order = [];                  
    this.sort = { column: ROW_NUMBER_COLUMN, direction: 'none' };
    this.widths = [];
    this.numberWidth = 56;
    this.modified = false;
    this.editor = null;             
    this.renderedRange = { first: -1, last: -1 };
    this.renderScheduled = false;
    this.listeners = { change: [], sort: [] };
    this.collator = new Intl.Collator('uk', { numeric: true, sensitivity: 'base' });
    this.measureContext = document.createElement('canvas').getContext('2d');

    this.buildSkeleton();
    container.addEventListener('scroll', () => this.onScroll());
    window.addEventListener('resize', () => this.onResize());
    this.head.addEventListener('contextmenu', (event) => this.onHeaderContextMenu(event));
    this.body.addEventListener('dblclick', (event) => this.onCellDoubleClick(event));
  }

  addListener(event, callback) {
    if (!Object.hasOwn(this.listeners, event)) {
      throw new Error('Невідома подія таблиці: ' + event);
    }
    this.listeners[event].push(callback);
  }

  notify(event) {
    for (const callback of this.listeners[event]) callback();
  }


  buildSkeleton() {
    this.container.classList.add('tv-root');
    this.table = document.createElement('table');
    this.table.className = 'tv-table';
    this.colgroup = document.createElement('colgroup');
    const thead = document.createElement('thead');
    this.head = document.createElement('tr');
    thead.appendChild(this.head);
    this.body = document.createElement('tbody');
    this.table.append(this.colgroup, thead, this.body);

    this.placeholder = document.createElement('div');
    this.placeholder.className = 'tv-empty';
    this.placeholder.textContent = 'Таблицю не завантажено';
    this.container.append(this.table, this.placeholder);
    this.table.hidden = true;
  }


  setData(columns, rows) {
    this.cancelEdit();
    this.columns = Array.from(columns, cleanCell);
    this.rows = Array.from(rows, (row) =>
      this.columns.map((_, c) => cleanCell(c < row.length ? row[c] : '')));
    this.sort = { column: ROW_NUMBER_COLUMN, direction: 'none' };
    this.order = this.rows.map((_, i) => i);
    this.modified = false;
    this.measureWidths();
    this.container.scrollTop = 0;
    this.container.scrollLeft = 0;
    this.table.hidden = this.columns.length === 0;
    this.placeholder.hidden = this.columns.length > 0;
    this.renderHeader();
    this.renderRows(true);
  }

  getData() {
    return {
      columns: this.columns.slice(),
      rows: this.rows.map((row) => row.slice())
    };
  }

  getRowCount() { return this.rows.length; }
  getColumnCount() { return this.columns.length; }
  getColumnName(column) { return this.columns[column]; }
  isModified() { return this.modified; }

  markSaved() {
    this.modified = false;
  }

  setCell(row, col, value) {
    if (!this.isCell(row, col)) throw new RangeError('Немає такої клітинки');
    this.cancelEdit();
    this.rows[row][col] = cleanCell(value);
    this.afterEdit();
  }

  insertRow(index, cells = []) {
    if (!Number.isInteger(index) || index < 0 || index > this.rows.length) {
      throw new RangeError('Некоректна позиція рядка');
    }
    this.cancelEdit();
    this.rows.splice(index, 0, this.columns.map((_, c) => cleanCell(c < cells.length ? cells[c] : '')));
    this.afterEdit();
  }

  removeRow(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.rows.length) {
      throw new RangeError('Немає такого рядка');
    }
    this.cancelEdit();
    this.rows.splice(index, 1);
    this.afterEdit();
  }

  setColumnName(col, name) {
    if (!Number.isInteger(col) || col < 0 || col >= this.columns.length) {
      throw new RangeError('Немає такого стовпчика');
    }
    this.cancelEdit();
    this.columns[col] = cleanCell(name);
    this.measureWidths();
    this.modified = true;
    this.renderHeader();
    this.renderRows(true);
    this.notify('change');
  }

  isCell(row, col) {
    return Number.isInteger(row) && Number.isInteger(col) &&
      row >= 0 && row < this.rows.length && col >= 0 && col < this.columns.length;
  }

  afterEdit() {
    this.modified = true;
    this.applySort();
    this.numberWidth = this.measureNumberWidth();
    this.renderHeader();
    this.renderRows(true);
    this.notify('change');
  }


  getSortState() {
    return { column: this.sort.column, direction: this.sort.direction };
  }

  sortBy(column, direction) {
    const columnOk = Number.isInteger(column) && column >= ROW_NUMBER_COLUMN && column < this.columns.length;
    if (!columnOk || !['asc', 'desc', 'none'].includes(direction)) {
      throw new RangeError('Некоректні параметри сортування');
    }
    this.cancelEdit();
    this.sort = direction === 'none'
      ? { column: ROW_NUMBER_COLUMN, direction: 'none' }
      : { column, direction };
    this.applySort();
    this.renderHeader();
    this.renderRows(true);
    this.notify('sort');
  }

  cycleSort(column) {
    let direction = 'asc';
    if (this.sort.column === column && this.sort.direction === 'asc') direction = 'desc';
    else if (this.sort.column === column && this.sort.direction === 'desc') direction = 'none';
    this.sortBy(column, direction);
  }

  applySort() {
    const order = this.rows.map((_, i) => i);
    const { column, direction } = this.sort;
    if (direction !== 'none') {
      const sign = direction === 'asc' ? 1 : -1;
      if (column === ROW_NUMBER_COLUMN) {
        order.sort((a, b) => sign * (a - b));         
      } else {
        order.sort((a, b) => {
          const result = this.collator.compare(this.rows[a][column], this.rows[b][column]);
          return result !== 0 ? sign * result : a - b;  
        });
      }
    }
    this.order = order;
  }

  indicator(column) {
    if (this.sort.column !== column || this.sort.direction === 'none') return '';
    return this.sort.direction === 'asc' ? ' ▲' : ' ▼';
  }

  onHeaderContextMenu(event) {
    const th = event.target.closest('th');
    if (!th) return;
    event.preventDefault();
    this.cycleSort(Number(th.dataset.col));
  }


  measureNumberWidth() {
    this.measureContext.font = FONT;
    return Math.max(52, Math.ceil(this.measureContext.measureText(String(this.rows.length)).width) + 26);
  }

  measureWidths() {
    const context = this.measureContext;
    context.font = FONT;
    const sample = Math.min(this.rows.length, SAMPLE_ROWS);
    this.widths = this.columns.map((name, c) => {
      let width = context.measureText(name + ' ▼').width;
      for (let r = 0; r < sample; r++) {
        width = Math.max(width, context.measureText(this.rows[r][c]).width);
      }
      return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.ceil(width) + 22));
    });
    this.numberWidth = this.measureNumberWidth();
  }


  renderHeader() {
    this.colgroup.replaceChildren();
    this.head.replaceChildren();

    const widths = [this.numberWidth, ...this.widths];
    widths.forEach((width) => {
      const col = document.createElement('col');
      col.style.width = width + 'px';
      this.colgroup.appendChild(col);
    });
    this.table.style.width = widths.reduce((sum, w) => sum + w, 0) + 'px';

    const numberHeader = document.createElement('th');
    numberHeader.className = 'tv-num';
    numberHeader.dataset.col = String(ROW_NUMBER_COLUMN);
    numberHeader.textContent = '№' + this.indicator(ROW_NUMBER_COLUMN);
    numberHeader.title = 'Права кнопка миші — сортування за номерами';
    this.head.appendChild(numberHeader);

    this.columns.forEach((name, c) => {
      const th = document.createElement('th');
      th.dataset.col = String(c);
      th.textContent = name + this.indicator(c);
      th.title = 'Права кнопка миші — сортування: за зростанням, за спаданням, без сортування';
      this.head.appendChild(th);
    });
  }

  renderRows(force = false) {
    const total = this.order.length;
    const top = this.container.scrollTop;
    const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - BUFFER_ROWS);
    const last = Math.min(total, Math.ceil((top + this.container.clientHeight) / ROW_HEIGHT) + BUFFER_ROWS);
    if (!force && first === this.renderedRange.first && last === this.renderedRange.last) return;
    this.renderedRange = { first, last };

    const fragment = document.createDocumentFragment();
    if (first > 0) fragment.appendChild(this.createSpacer(first * ROW_HEIGHT));
    for (let display = first; display < last; display++) {
      fragment.appendChild(this.createRow(display));
    }
    if (last < total) fragment.appendChild(this.createSpacer((total - last) * ROW_HEIGHT));
    this.body.replaceChildren(fragment);
  }

  createSpacer(height) {
    const tr = document.createElement('tr');
    tr.className = 'tv-spacer';
    tr.style.height = height + 'px';
    const td = document.createElement('td');
    td.colSpan = this.columns.length + 1;
    tr.appendChild(td);
    return tr;
  }

  createRow(display) {
    const dataIndex = this.order[display];
    const row = this.rows[dataIndex];
    const tr = document.createElement('tr');
    tr.className = display % 2 === 1 ? 'tv-row odd' : 'tv-row';
    tr.dataset.row = String(dataIndex);

    const number = document.createElement('td');
    number.className = 'tv-num';
    number.textContent = String(dataIndex + 1);   
    tr.appendChild(number);

    row.forEach((text, c) => {
      const td = document.createElement('td');
      td.dataset.col = String(c);
      td.textContent = text;
      tr.appendChild(td);
    });
    return tr;
  }

  scheduleRender() {
    if (this.renderScheduled) return;
    this.renderScheduled = true;
    requestAnimationFrame(() => {
      this.renderScheduled = false;
      this.renderRows();
    });
  }

  onScroll() {
    this.commitEdit();
    this.scheduleRender();
  }

  onResize() {
    this.commitEdit();
    this.renderedRange = { first: -1, last: -1 };
    this.scheduleRender();
  }


  onCellDoubleClick(event) {
    const cell = event.target.closest('td[data-col]');
    if (!cell || cell.classList.contains('tv-num') || !cell.parentElement.dataset.row) return;
    this.beginEdit(cell);
  }

  beginEdit(cell) {
    this.commitEdit();
    const row = Number(cell.parentElement.dataset.row);
    const col = Number(cell.dataset.col);
    if (!this.isCell(row, col)) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tv-edit';
    input.value = this.rows[row][col];
    input.addEventListener('keydown', (event) => this.onEditKeyDown(event));
    input.addEventListener('blur', () => this.commitEdit());
    cell.replaceChildren(input);
    this.editor = { input, row, col };
    input.focus();
    input.select();
  }

  onEditKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelEdit();
    }
  }

  commitEdit() {
    const editor = this.editor;
    if (!editor) return;
    this.editor = null;
    if (editor.input.value !== this.rows[editor.row][editor.col]) {
      this.setCell(editor.row, editor.col, editor.input.value);
    } else {
      this.renderRows(true);
    }
  }

  cancelEdit() {
    if (!this.editor) return;
    this.editor = null;
    this.renderRows(true);
  }
}