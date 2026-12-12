import { TableViewClass, ROW_NUMBER_COLUMN } from './TableView/TableView.js';

class TablePage {
  constructor() {
    this.table = new TableViewClass(document.getElementById('view'));
    this.status = document.getElementById('status');
    this.fileName = '';

    this.table.addListener('change', () => this.onTableChange());
    this.table.addListener('sort', () => this.updateStatus());

    window.tableApi.onLoad((data) => this.onLoad(data));
    window.tableApi.onRequestData((id) => this.onRequestData(id));
    window.tableApi.onSaved(() => this.onSaved());
  }

  onLoad(data) {
    this.fileName = data.name;
    this.table.setData(data.columns, data.rows);
    this.report();
    this.updateStatus();
  }

  onRequestData(id) {
    window.tableApi.sendData(id, this.table.getData());
  }

  onSaved() {
    this.table.markSaved();
    this.report();
    this.updateStatus();
  }

  onTableChange() {
    this.report();
    this.updateStatus();
  }

  report() {
    window.tableApi.reportState({
      modified: this.table.isModified(),
      rows: this.table.getRowCount(),
      columns: this.table.getColumnCount()
    });
  }

  updateStatus() {
    if (this.table.getColumnCount() === 0) {
      this.status.textContent = 'Файл → Відкрити… — виберіть таблицю';
      return;
    }
    const sort = this.table.getSortState();
    let text = this.fileName + ' | рядків: ' + this.table.getRowCount() +
      ' | стовпчиків: ' + this.table.getColumnCount();
    if (sort.direction !== 'none') {
      const name = sort.column === ROW_NUMBER_COLUMN ? '№' : this.table.getColumnName(sort.column);
      text += ' | сортування: ' + name + (sort.direction === 'asc' ? ' (за зростанням)' : ' (за спаданням)');
    }
    if (this.table.isModified()) text += ' | є незаписані зміни';
    this.status.textContent = text;
  }
}

new TablePage();