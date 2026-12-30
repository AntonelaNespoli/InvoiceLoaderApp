import Papa from 'papaparse';
import {
  cents,
  key,
  uid,
  validate,
  type Batch,
  type Ledger,
  type Line,
} from '../domain/ledger';
export const header =
  'operacion;contacto;punto;numero;emision;vencimiento;neto;tasa';
export function parseCsv(raw: string, db: Ledger, batch: Batch, day: string) {
  const parsed = Papa.parse<string[]>(raw, {
    delimiter: ';',
    skipEmptyLines: 'greedy',
  });
  const rows = parsed.data;
  if (rows.shift()?.join(';') !== header || rows.length > 5000 || !rows.length)
    throw Error('invalid');
  const problems = parsed.errors.map((e) => ({
    row: (e.row ?? 0) + 1,
    code: 'invalid',
  }));
  const seen = new Map<string, number>();
  const lines: Line[] = [];
  const contacts = new Map(db.contacts.map((c) => [c.id, c]));
  const occupied = new Set([
    ...db.batches
      .filter((b) => b.id !== batch.id)
      .flatMap((b) => b.lines.map((l) => key(b.kind, l))),
    ...batch.lines.map((l) => key(batch.kind, l)),
  ]);
  rows.forEach((cells, i) => {
    const [op, code, point, number, issued, due, net, rate] = cells.map((c) =>
      c.trim(),
    );
    const row = i + 2;
    if (
      cells.length !== 8 ||
      op !== (batch.kind === 'sale' ? 'venta' : 'compra') ||
      !['0', '10,5', '21', '27'].includes(rate)
    ) {
      problems.push({ row, code: 'invalid' });
      return;
    }
    const l = {
      id: uid(),
      contact: code.toUpperCase(),
      point,
      number,
      issued,
      due,
      net: cents(net),
      rate: Number(rate.replace(',', '.')) * 100,
    };
    const id = key(batch.kind, l);
    if (seen.has(id)) problems.push({ row: seen.get(id)!, code: 'duplicate' });
    if (occupied.has(id) || seen.has(id))
      problems.push({ row, code: 'duplicate' });
    seen.set(id, row);
    const person = contacts.get(l.contact);
    try {
      validate(
        { ...db, contacts: person ? [person] : [], batches: [] },
        { ...batch, lines: [l] },
        day,
      );
      lines.push({ ...l, name: person?.name });
    } catch (e) {
      problems.push({ row, code: (e as Error).message });
    }
  });
  return { lines, problems };
}
