const MAX_ROWS = 200000;
const MAX_COLUMNS = 500;

function cleanCell(value) {
  return String(value).replace(/[\t\r\n]+/g, ' ');
}

function normalize(columns, rows) {
  if (!Array.isArray(columns) || !Array.isArray(rows)) {
    throw new Error('Некоректний формат таблиці');
  }
  if (rows.length > MAX_ROWS) {
    throw new Error('У таблиці забагато рядків (максимум ' + MAX_ROWS + ')');
  }

  let width = columns.length;
  for (const row of rows) {
    if (!Array.isArray(row)) throw new Error('Некоректний рядок таблиці');
    width = Math.max(width, row.length);
  }
  if (width === 0) {
    throw new Error('Таблиця не містить жодного стовпчика');
  }
  if (width > MAX_COLUMNS) {
    throw new Error('У таблиці забагато стовпчиків (максимум ' + MAX_COLUMNS + ')');
  }

  const names = [];
  for (let c = 0; c < width; c++) {
    const name = c < columns.length ? cleanCell(columns[c]) : '';
    names.push(name === '' ? 'Стовпчик ' + (c + 1) : name);
  }
  const table = rows.map((row) => {
    const cells = [];
    for (let c = 0; c < width; c++) {
      cells.push(c < row.length ? cleanCell(row[c]) : '');
    }
    return cells;
  });
  return { columns: names, rows: table };
}

function parse(text) {
  let source = String(text);
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);   

  const lines = source.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length === 0) {
    throw new Error('Файл порожній: у ньому немає навіть рядка з назвами стовпчиків');
  }
  if (lines.length - 1 > MAX_ROWS) {
    throw new Error('У файлі забагато рядків (максимум ' + MAX_ROWS + ')');
  }

  const header = lines[0].split('\t');
  const rows = lines.slice(1).map((line) => line.split('\t'));
  return normalize(header, rows);
}

function serialize(columns, rows) {
  const table = normalize(columns, rows);
  const lines = [table.columns.join('\t')];
  for (const row of table.rows) {
    lines.push(row.join('\t'));
  }
  return lines.join('\n') + '\n';
}

module.exports = { parse, serialize, normalize, MAX_ROWS, MAX_COLUMNS };