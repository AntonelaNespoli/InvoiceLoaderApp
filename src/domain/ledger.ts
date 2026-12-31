export type Kind = 'sale' | 'purchase';
export type Contact = {
  id: string;
  name: string;
  role: Kind | 'both';
  archived: boolean;
  email?: string;
  phone?: string;
  incomplete?: boolean;
  notes?: string;
};
export type Line = {
  id: string;
  contact: string;
  point: string;
  number: string;
  net: number;
  rate: number;
  extras?: Levy[];
  issued: string;
  due: string;
  name?: string;
};
export type Batch = {
  id: string;
  title: string;
  kind: Kind;
  confirmed: boolean;
  lines: Line[];
};
export type Movement = {
  id: string;
  line: string;
  date: string;
  amount: number;
  reference: string;
  reason?: string;
};
export type Ledger = {
  contacts: Contact[];
  batches: Batch[];
  moves: Movement[];
  revision: string;
};
export const uid = () => crypto.randomUUID();
export const empty = (): Ledger => ({
  contacts: [],
  batches: [],
  moves: [],
  revision: uid(),
});
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
export const shift = (day: string, n: number) =>
  new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
export function cents(raw: string, en = false) {
  const valid = en
    ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
    : /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
  if (!valid.test(raw.trim())) return 0;
  const [whole, part = ''] = (
    en ? raw.replaceAll(',', '') : raw.replaceAll('.', '').replace(',', '.')
  )
    .trim()
    .split('.');
  const n = Number(whole) * 100 + Number(part.padEnd(2, '0'));
  return Number.isSafeInteger(n) ? n : 0;
}
// Codes identify immutable demo rates. Persist a copy on the invoice.
export const vatRates = { IVA0: 0, IVA105: 1050, IVA21: 2100, IVA27: 2700 };
export const levies = [
  { code: 'IIBB3', rate: 300 },
  { code: 'MUN1', rate: 100 },
] as const;
export type Levy = (typeof levies)[number];
export function charge(l: Pick<Line, 'net' | 'rate'>) {
  return Number((BigInt(l.net) * BigInt(l.rate) + 5000n) / 10000n);
}
export function tax(l: Pick<Line, 'net' | 'rate' | 'extras'>) {
  return (l.extras ?? []).reduce(
    (sum, e) => sum + charge({ net: l.net, rate: e.rate }),
    charge(l),
  );
}
export const total = (l: Line) => l.net + tax(l);
export function accounts(db: Ledger) {
  const applied = new Map<string, number>();
  for (const m of db.moves)
    if (!m.reason) applied.set(m.line, (applied.get(m.line) || 0) + m.amount);
  return db.batches
    .filter((b) => b.confirmed)
    .flatMap((b) =>
      b.lines.map((l) => ({
        ...l,
        kind: b.kind,
        batch: b.id,
        title: b.title,
        paid: applied.get(l.id) || 0,
        balance: total(l) - (applied.get(l.id) || 0),
      })),
    );
}
export type Account = ReturnType<typeof accounts>[number];
export type Command =
  | { op: 'contact'; contact: Contact; edit: boolean }
  | { op: 'save'; batch: Batch }
  | { op: 'discard'; id: string }
  | { op: 'move'; move: Movement }
  | { op: 'void'; id: string; reason: string };
function check(ok: unknown, error: string): asserts ok {
  if (!ok) throw Error(error);
}
export function dateOk(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    shift(value, 0) === value
  );
}
export function key(kind: Kind, l: Line) {
  return JSON.stringify([
    kind,
    kind === 'sale' ? 'self' : l.contact,
    Number(l.point),
    Number(l.number),
  ]);
}
export function validate(db: Ledger, b: Batch, day: string) {
  check(
    b.title.trim() &&
      ['sale', 'purchase'].includes(b.kind) &&
      (!b.confirmed || b.lines.length),
    'invalid',
  );
  const other = db.batches.filter((a) => a.id !== b.id);
  const keys = new Set(
    other.flatMap((a) => a.lines.map((l) => key(a.kind, l))),
  );
  const ids = new Set(other.flatMap((a) => a.lines.map((l) => l.id)));
  const people = new Map(db.contacts.map((c) => [c.id, c]));
  let sum = 0;
  for (const l of b.lines) {
    const c = people.get(l.contact);
    check(
      c && !c.archived && (c.role === 'both' || c.role === b.kind),
      'contact',
    );
    check(
      /^\d{1,5}$/.test(l.point) &&
        +l.point &&
        /^\d{1,8}$/.test(l.number) &&
        +l.number,
      'number',
    );
    check(
      dateOk(l.issued) && l.issued <= day && dateOk(l.due) && l.due >= l.issued,
      'date',
    );
    check(
      Number.isSafeInteger(l.net) &&
        l.net > 0 &&
        Object.values(vatRates).some((r) => r === l.rate) &&
        (l.extras ?? []).every((e) =>
          levies.some((v) => v.code === e.code && v.rate === e.rate),
        ) &&
        new Set(l.extras?.map((e) => e.code)).size === (l.extras?.length ?? 0),
      'amount',
    );
    sum += total(l);
    check(Number.isSafeInteger(sum), 'amount');
    const k = key(b.kind, l);
    check(!keys.has(k) && !ids.has(l.id), 'duplicate');
    keys.add(k);
    ids.add(l.id);
  }
}
export function apply(db: Ledger, cmd: Command, day = today()) {
  switch (cmd.op) {
    case 'contact': {
      const c = cmd.contact;
      check(
        c.name.trim() &&
          c.id.trim() &&
          ['sale', 'purchase', 'both'].includes(c.role),
        'invalid',
      );
      check(db.contacts.some((a) => a.id === c.id) === cmd.edit, 'duplicate');
      const active = new Set(
        accounts(db)
          .filter((a) => a.balance)
          .map((a) => a.id),
      );
      for (const b of db.batches)
        if (
          b.lines.some(
            (l) => l.contact === c.id && (!b.confirmed || active.has(l.id)),
          )
        )
          check(
            !c.archived && (c.role === 'both' || c.role === b.kind),
            'active',
          );
      db.contacts = [c, ...db.contacts.filter((a) => a.id !== c.id)];
      break;
    }
    case 'discard':
      check(
        db.batches.some((b) => b.id === cmd.id && !b.confirmed),
        'locked',
      );
      db.batches = db.batches.filter((b) => b.id !== cmd.id);
      break;
    case 'save': {
      const b = cmd.batch,
        old = db.batches.find((a) => a.id === b.id);
      check(
        !old?.confirmed && (!old?.lines.length || old.kind === b.kind),
        'locked',
      );
      validate(db, b, day);
      const names = new Map(db.contacts.map((c) => [c.id, c.name]));
      db.batches = [
        {
          ...b,
          lines: b.lines.map((l) => ({
            ...l,
            point: l.point.padStart(5, '0'),
            number: l.number.padStart(8, '0'),
            name: names.get(l.contact),
          })),
        },
        ...db.batches.filter((a) => a.id !== b.id),
      ];
      break;
    }
    case 'move': {
      const m = cmd.move,
        a = accounts(db).find((l) => l.id === m.line);
      check(a && !m.reason && !db.moves.some((i) => i.id === m.id), 'invalid');
      check(
        Number.isSafeInteger(m.amount) && m.amount > 0 && m.amount <= a.balance,
        'amount',
      );
      check(dateOk(m.date) && m.date >= a.issued && m.date <= day, 'date');
      db.moves.push(m);
      break;
    }
    case 'void': {
      const m = db.moves.find((i) => i.id === cmd.id);
      check(m && !m.reason && cmd.reason.trim(), 'invalid');
      const a = accounts(db).find((l) => l.id === m.line);
      check(
        db.contacts.some((c) => c.id === a?.contact && !c.archived),
        'contact',
      );
      m.reason = cmd.reason.trim();
      break;
    }
  }
  db.revision = uid();
  return db;
}
