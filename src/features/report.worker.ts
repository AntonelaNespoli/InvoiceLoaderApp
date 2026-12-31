import { Workbook } from 'exceljs';
import type { Sheet } from './export';
export async function report(sheets: Sheet[]) {
  const book = new Workbook();
  for (const { name, headers, rows, amounts, dates = [] } of sheets) {
    const ws = book.addWorksheet(name, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    ws.addRow(headers);
    ws.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF101187' },
      };
    });
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length },
    };
    const widths = headers.map((h) => Math.max(20, h.length + 6));
    for (const row of rows)
      ws.addRow(
        row.map((v, i) => {
          if (amounts.includes(i)) {
            widths[i] = Math.max(26, widths[i]);
            return Number(v) / 100;
          }
          if (dates.includes(i) && v !== 'Total')
            return new Date(v + 'T00:00:00Z');
          widths[i] = Math.max(widths[i], String(v).length + 4);
          return v;
        }),
      );
    ws.columns.forEach((col, i) => {
      col.width = Math.min(widths[i], 80);
      if (amounts.includes(i))
        col.numFmt = '"ARS" #,##0.00;[Red]-"ARS" #,##0.00';
      if (dates.includes(i)) col.numFmt = 'dd/mm/yyyy';
    });
  }
  return book.xlsx.writeBuffer();
}
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await report(data));
  } catch {
    self.postMessage(null);
  }
};
