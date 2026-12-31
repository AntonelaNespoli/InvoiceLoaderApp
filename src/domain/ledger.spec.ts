import { it, expect } from 'vitest';
import { accounts, apply, empty, cents, tax, type Batch } from './ledger';
const day = '2026-04-15';
function example() {
  const db = empty();
  db.contacts = ['A', 'B'].map((id) => ({
    id,
    name: id,
    archived: false,
    role: 'both',
  }));
  const batch: Batch = {
    id: '1',
    kind: 'sale',
    confirmed: true,
    title: 'Demo',
    lines: [
      {
        id: 'a',
        point: '1',
        number: '15',
        net: 100000,
        rate: 2100,
        issued: day,
        due: day,
        contact: 'A',
      },
    ],
  };
  return { db, batch };
}
it('keeps the input locale unambiguous', () => {
  expect(cents('10.23')).toBe(0);
  expect(cents('1.234,50')).toBe(123450);
  expect(cents('1,234.50', true)).toBe(123450);
});
it('rounds each invoice independently', () => {
  expect(tax({ net: 5, rate: 1050 })).toBe(1);
  expect(tax({ net: 10, rate: 0 })).toBe(0);
});
it('rejects the entire duplicate sale but allows distinct suppliers', () => {
  const { db, batch } = example();
  batch.lines.push({
    ...batch.lines[0],
    id: 'b',
    number: '00015',
    contact: 'B',
  });
  expect(() => apply(db, { op: 'save', batch }, day)).toThrow('duplicate');
  expect(db.batches).toHaveLength(0);
  apply(db, { op: 'save', batch: { ...batch, kind: 'purchase' } }, day);
  expect(accounts(db)).toHaveLength(2);
});
it('keeps draft amounts out of balances and locks confirmed batches', () => {
  const { db, batch } = example();
  apply(db, { op: 'save', batch: { ...batch, confirmed: false } }, day);
  expect(accounts(db)).toEqual([]);
  apply(db, { op: 'save', batch }, day);
  expect(() => apply(db, { op: 'discard', id: batch.id })).toThrow('locked');
});
it('handles partial settlement, overpayment and one reversal', () => {
  const { db, batch } = example();
  apply(db, { op: 'save', batch }, day);
  const move = { id: 'm', line: 'a', date: day, reference: '', amount: 50000 };
  apply(db, { op: 'move', move }, day);
  expect(accounts(db)[0].balance).toBe(71000);
  expect(() =>
    apply(db, { op: 'move', move: { ...move, id: '2', amount: 71001 } }, day),
  ).toThrow('amount');
  apply(db, { op: 'void', id: 'm', reason: 'test' });
  expect(accounts(db)[0].balance).toBe(121000);
  expect(() => apply(db, { op: 'void', id: 'm', reason: 'test' })).toThrow();
});
it('applies each levy to net and rejects duplicate levies', () => {
  const { db, batch } = example(),
    l = batch.lines[0];
  l.extras = [{ code: 'IIBB3', rate: 300 }];
  expect(tax(l)).toBe(24000);
  l.extras.push(l.extras[0]);
  expect(() => apply(db, { op: 'save', batch }, day)).toThrow('amount');
});
