import Papa from 'papaparse';
import {
  cents,
  dateOk,
  key,
  uid,
  levies,
  vatRates,
  type Batch,
  type Ledger,
  type Line,
} from '../domain/ledger';
export const header = 'codigo;punto;numero;emision;vencimiento;neto;impuestos';
export function parseCsv(raw: string, db: Ledger, batch: Batch, day: string) {
  const parsed = Papa.parse<string[]>(raw, {
    delimiter: ';',
    skipEmptyLines: 'greedy',
  });
  const rows = parsed.data;
  const cols = (rows.shift() || []).map((v) =>
    v
      .trim()
      .toLowerCase()
      .replace(/^contacto$/, 'codigo'),
  );
  const missing = header
    .split(';')
    .filter(
      (c) => !cols.includes(c) && !(c === 'impuestos' && cols.includes('tasa')),
    );
  const problems: { row: number; field: string; code: string }[] =
    parsed.errors.map((e) => ({
      row: (e.row ?? 0) + 1,
      field: 'CSV',
      code: 'structure',
    }));
  const lines: Line[] = [];
  const count = rows.length;
  if (
    missing.length ||
    cols.length !== new Set(cols).size ||
    !count ||
    count > 5000 ||
    (cols.includes('impuestos') && cols.includes('tasa'))
  ) {
    problems.push({
      row: 1,
      field: missing.join(', ') || 'CSV',
      code: missing.length ? 'missing' : 'structure',
    });
    return { lines, problems, count, valid: 0 };
  }
  const occupied = new Set(
    [...db.batches.filter((b) => b.id !== batch.id), batch].flatMap((b) =>
      b.lines.map((l) => key(b.kind, l)),
    ),
  );
  const seen = new Map<string, number>(),
    contacts = new Map(db.contacts.map((c) => [c.id, c]));
  rows.forEach((cells, i) => {
    const row = i + 2,
      problem = (field: string, code: string) =>
        problems.push({ row, field, code });
    if (cells.length !== cols.length) {
      problem('CSV', 'structure');
    }
    const get = (field: string) => cells[cols.indexOf(field)]?.trim() || '';
    const op = get('operacion').toLowerCase();
    if (op && op !== (batch.kind === 'sale' ? 'venta' : 'compra'))
      problem('operacion', 'operation');
    const person = contacts.get(get('codigo').toUpperCase());
    if (
      !person ||
      person.archived ||
      (person.role !== 'both' && person.role !== batch.kind)
    )
      problem('codigo', 'contact');
    const taxes = get('impuestos')
      .toUpperCase()
      .split('|')
      .map((t) => t.trim());
    const vats = Object.entries(vatRates).filter(([k]) => taxes.includes(k));
    const extras = levies.filter((e) => taxes.includes(e.code));
    const legacy = get('tasa');
    if (
      cols.includes('tasa')
        ? !['0', '10,5', '21', '27'].includes(legacy)
        : vats.length !== 1 || taxes.length !== 1 + extras.length
    )
      problem(cols.includes('tasa') ? 'tasa' : 'impuestos', 'taxes');
    const rate = legacy ? Number(legacy.replace(',', '.')) * 100 : vats[0]?.[1];
    const point = get('punto'),
      number = get('numero'),
      net = cents(get('neto')),
      issued = get('emision'),
      due = get('vencimiento');
    if (!/^\d{1,5}$/.test(point) || !+point) problem('punto', 'number');
    if (!/^\d{1,8}$/.test(number) || !+number) problem('numero', 'number');
    if (!net || get('neto').includes('.')) problem('neto', 'amount');
    if (!dateOk(issued) || issued > day) problem('emision', 'date');
    if (!dateOk(due) || due < issued) problem('vencimiento', 'date');
    const l = {
      id: uid(),
      point,
      number,
      net,
      rate,
      extras,
      issued,
      due,
      contact: get('codigo').toUpperCase(),
      name: person?.name,
    };
    const id = key(batch.kind, l),
      first = seen.get(id);
    if (first || occupied.has(id)) problem('numero', 'duplicate');
    if (first)
      problems.push({ row: first, field: 'numero', code: 'duplicate' });
    seen.set(id, row);
    lines.push(l);
  });
  const bad = new Set(problems.map((e) => e.row));
  const accepted = lines.filter((_, i) => !bad.has(i + 2));
  return {
    lines: accepted,
    problems,
    count,
    valid: count - [...bad].filter((n) => n > 1).length,
  };
}
