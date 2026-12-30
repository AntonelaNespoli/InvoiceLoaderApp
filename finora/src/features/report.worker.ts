import { Workbook } from 'exceljs';
import { tax, total, type Movement, type Account } from '../domain/ledger';
interface Report {
  rows: Account[];
  moves: Movement[];
  date: string;
  lang: string;
  space: string;
  filters: string;
  source: string;
  scope: string;
}
function sheet(
  book: Workbook,
  title: string,
  columns: string[],
  amounts: number[],
) {
  const ws = book.addWorksheet(title, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.addRow(columns);
  ws.columns.forEach((c) => (c.width = 22));
  ws.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF101187' },
    };
  });
  amounts.forEach((index) => (ws.getColumn(index).numFmt = '"ARS" #,##0.00'));
  return ws;
}
export async function report({
  rows,
  moves,
  date,
  lang,
  filters,
  space,
  scope,
  source,
}: Report) {
  const t = (es: string, en: string) => (lang === 'es' ? es : en);
  const book = new Workbook();
  const summary = sheet(book, t('Resumen', 'Summary'), [source, scope], []);
  const moveSheet = t('Movimientos', 'Transactions');
  const byId = new Map(rows.map((a) => [a.id, a]));
  const types = [t('Ventas', 'Sales'), t('Compras', 'Purchases')];
  summary.addRows([
    [t('Fecha', 'Date'), new Date(date)],
    ['ARS', space],
    [t('Filtros', 'Filters'), filters],
    [t('Lotes', 'Batches'), new Set(rows.map((a) => a.batch)).size],
    [t('Facturas', 'Invoices'), rows.length],
    [],
    ['', 'Total', t('Aplicado', 'Applied'), t('Saldo', 'Balance')],
  ]);
  for (const [i, k] of ['sale', 'purchase'].entries()) {
    const group = rows.filter((a) => a.kind === k);
    const sum = (fn: (a: Account) => number) =>
      group.reduce((n, a) => n + fn(a), 0) / 100;
    const r = summary.addRow([
      types[i],
      sum(total),
      sum((a) => a.paid),
      sum((a) => a.balance),
    ]);
    for (const index of [2, 3, 4]) r.getCell(index).numFmt = '"ARS" #,##0.00';
  }
  const detail = sheet(
    book,
    t('Facturas', 'Invoices'),
    t(
      'Lote|Tipo|Número|Contacto|Emisión|Vence|Neto|Tasa|Impuesto|Total|Aplicado|Saldo|Estado',
      'Batch|Type|Number|Contact|Issued|Due|Net|Rate|Tax|Total|Applied|Balance|Status',
    ).split('|'),
    [7, 9, 10, 11, 12],
  );
  detail.getColumn(8).numFmt = '0.0%';
  for (const a of rows)
    detail.addRow([
      a.title,
      types[a.kind === 'sale' ? 0 : 1],
      a.point + '-' + a.number,
      a.name,
      new Date(a.issued),
      new Date(a.due),
      a.net / 100,
      a.rate / 10000,
      tax(a) / 100,
      total(a) / 100,
      a.paid / 100,
      a.balance / 100,
      !a.balance
        ? t('Saldada', 'Settled')
        : a.due < date
          ? t('Vencida', 'Overdue')
          : a.paid
            ? t('Parcial', 'Partial')
            : t('Pendiente', 'Open'),
    ]);
  if (moves.length) {
    const ws = sheet(
      book,
      moveSheet,
      t(
        'Factura|Contacto|Fecha|Importe|Referencia|Anulación|Vigente',
        'Invoice|Contact|Date|Amount|Reference|Void reason|Active amount',
      ).split('|'),
      [4, 7],
    );
    for (const m of moves) {
      const a = byId.get(m.line);
      if (a)
        ws.addRow([
          a.point + '-' + a.number,
          a.name,
          new Date(m.date),
          m.amount / 100,
          m.reference,
          m.reason || '',
          m.reason ? 0 : m.amount / 100,
        ]);
    }
  }
  return book.xlsx.writeBuffer();
}
self.onmessage = (e) =>
  report(e.data)
    .then((data) => self.postMessage(data))
    .catch(() => self.postMessage(null));
