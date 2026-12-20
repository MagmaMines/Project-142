import assert from 'node:assert';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { createRequire } from 'node:module';
// SheetJS's CommonJS build reads and writes files through fs on its own.
const XLSX = createRequire(import.meta.url)('xlsx');
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Sales');
ws.columns = [{ header: 'Region', key: 'region', width: 12 }, { header: 'Q1', key: 'q1' }, { header: 'Q2', key: 'q2' }, { header: 'Total', key: 'total' }];
[['EU', 120, 140], ['US', 200, 180], ['APAC', 90, 130]].forEach(([region, q1, q2], i) => ws.addRow({ region, q1, q2, total: { formula: `B${i + 2}+C${i + 2}`, result: q1 + q2 } }));
ws.getRow(1).font = { bold: true };
ws.getCell('A6').value = new Date(Date.UTC(2024, 0, 15));
await wb.xlsx.writeFile('sales.xlsx');
const back = new ExcelJS.Workbook();
await back.xlsx.readFile('sales.xlsx');
const sheet = back.getWorksheet('Sales');
assert.equal(sheet.getCell('A3').value, 'US');
assert.equal(sheet.getCell('D4').value.formula, 'B4+C4');
assert.equal(sheet.getRow(1).font.bold, true);
// exceljs streaming writer
const stream = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: 'big.xlsx' });
const big = stream.addWorksheet('rows');
for (let i = 0; i < 5000; i++) big.addRow([i, 'row ' + i, i * 1.5]).commit();
await stream.commit();
// SheetJS reads both files and writes CSV.
const parsed = XLSX.readFile('big.xlsx');
const rows = XLSX.utils.sheet_to_json(parsed.Sheets.rows, { header: 1 });
assert.equal(rows.length, 5000); assert.deepEqual(rows[4999], [4999, 'row 4999', 7498.5]);
const sales = XLSX.utils.sheet_to_json(XLSX.readFile('sales.xlsx').Sheets.Sales);
assert.deepEqual(sales.filter(r => typeof r.Total === 'number').map(r => r.Total), [260, 380, 220]);
const csvBook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(csvBook, XLSX.utils.aoa_to_sheet([['a', 'b'], [1, 'x,y']]), 'S');
assert.equal(XLSX.utils.sheet_to_csv(csvBook.Sheets.S), 'a,b\n1,"x,y"');
console.log('PASS spreadsheets');
