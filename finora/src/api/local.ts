import Dexie from 'dexie';
import { http, HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';
import {
  apply,
  empty,
  shift,
  today,
  uid,
  type Ledger,
  type Command,
} from '../domain/ledger';

function seed() {
  const db = empty(),
    day = today();
  const names = [
    'Estudio Lila',
    'Papelera Sur',
    'Café Nube',
    'Taller Norte',
    'Casa Menta',
    'Luz Editorial',
  ];
  db.contacts = names.map((name, i) => ({
    id: 'C00' + (i + 1),
    name,
    role: 'both',
    archived: false,
  }));
  for (let i = 0; i < 20; i++) {
    const id = uid(),
      contact = db.contacts[i % 6],
      net =
        ([185000, 94300, 324000, 186000, 141000, 64000][i % 6] +
          Math.floor(i / 6) * 5000) *
        100;
    const due = shift(day, [-3, 0, 1, 3, 6, -1][i % 6]);
    const issued = shift(day, -24);
    db.batches.push({
      id: uid(),
      title: 'F-' + (1042 + i),
      kind: i % 2 ? 'purchase' : 'sale',
      confirmed: true,
      lines: [
        {
          id,
          contact: contact.id,
          name: contact.name,
          point: '00001',
          number: String(1042 + i).padStart(8, '0'),
          net,
          rate: 0,
          due,
          issued,
        },
      ],
    });
    const amount = i >= 5 ? net : [4000000, 0, 0, 6000000, 0][i];
    if (amount)
      db.moves.push({
        line: id,
        id: uid(),
        amount,
        date: shift(day, -Math.min(i, Number(day.slice(-2)) - 1)),
        reference: 'Demo',
      });
  }
  return db;
}

const store = new Dexie('finora-v1');
store.version(1).stores({ spaces: 'id', receipts: 'id' });
const spaces = store.table<{ id: string; data: Ledger }>('spaces');
const receipts = store.table<{ id: string; body: string }>('receipts');
type Packet = { revision: string; action: Command | { op: 'reset' } };
const pending = new Map<string, Packet>();
const endpoint = new URL('api/v1/', document.baseURI).href;
// Send only an opaque handle. Even if interception fails, no invoice data can leave the tab.
async function handle(space: string, id: string, write: boolean) {
  return store.transaction('rw', spaces, receipts, async () => {
    const current = await spaces.get(space);
    let data = current?.data ?? (space === 'demo' ? seed() : empty());
    if (write) {
      const packet = pending.get(id);
      if (!packet) throw Error('invalid');
      const previous = await receipts.get(id);
      if (previous) {
        if (previous.body !== JSON.stringify(packet)) throw Error('conflict');
        return data;
      }
      if (data.revision !== packet.revision) throw Error('conflict');
      if (packet.action.op === 'reset') {
        if (space !== 'demo') throw Error('invalid');
        data = seed();
      } else apply(data, packet.action);
      await receipts.put({ id, body: JSON.stringify(packet) });
    }
    if (!current || write) await spaces.put({ id: space, data });
    return data;
  });
}
const worker = setupWorker(
  http.all(endpoint + ':space', async ({ request, params }) => {
    try {
      const data = await handle(
        String(params['space']),
        request.headers.get('X-Finora') || '',
        request.method === 'POST',
      );
      return HttpResponse.json(data);
    } catch (e) {
      const error = e instanceof Error ? e.message : 'storage';
      return HttpResponse.json(
        { error },
        { status: error === 'conflict' ? 409 : 422 },
      );
    }
  }),
);
export async function start() {
  if (!navigator.serviceWorker) throw Error('worker');
  await worker.start({
    quiet: true,
    onUnhandledRequest: 'bypass',
    serviceWorker: {
      url: new URL('mockServiceWorker.js', document.baseURI).href,
      options: { scope: new URL('.', document.baseURI).href },
    },
  });
}
export async function request(
  space: string,
  packet?: Packet,
  id: string = uid(),
): Promise<Ledger> {
  if (!navigator.serviceWorker.controller) throw Error('worker');
  if (packet) pending.set(id, packet);
  try {
    const response = await fetch(endpoint + space, {
      method: packet ? 'POST' : 'GET',
      headers: { 'X-Finora': id },
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok || !result.revision)
      throw Error(result.error || 'storage');
    return result;
  } finally {
    pending.delete(id);
  }
}
