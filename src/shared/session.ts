import { preference } from './preferences';
import { Injectable, computed, signal } from '@angular/core';
import {
  accounts,
  empty,
  today,
  shift,
  type Command,
  type Account,
  type Kind,
} from '../domain/ledger';
import { request, start } from '../api/local';
import { interval, fromEvent, merge } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class Session {
  db = signal(empty());
  rows = computed(() => accounts(this.db()));
  day = signal(today());
  period = signal<number | null>(30);
  from = signal(shift(this.day(), -29));
  to = signal(this.day());
  lang = signal(
    preference('lang') || (navigator.language.startsWith('en') ? 'en' : 'es'),
  );
  theme = signal(preference('theme') || 'system');
  space = signal(preference('space') || 'demo');
  media = matchMedia('(prefers-color-scheme:dark)');
  system = signal(this.media.matches);
  dark = computed(() =>
    this.theme() === 'system' ? this.system() : this.theme() === 'dark',
  );
  busy = signal(false);
  error = signal('');
  ready = signal(false);
  channel = new BroadcastChannel('finora-changes');
  t = <T extends string | string[]>(es: T, en: T) =>
    this.lang() === 'es' ? es : en;
  money = (value: number) =>
    ' $ ' +
    (value / 100).toLocaleString(this.t('es-AR', 'en-US'), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  date = (iso: string) =>
    new Date(iso + 'T12:00:00Z').toLocaleDateString(this.t('es-AR', 'en-US'), {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  kind = (k: Kind) =>
    k === 'sale' ? this.t('Venta', 'Sale') : this.t('Compra', 'Purchase');
  role = (k: Kind | 'both') =>
    k === 'both'
      ? this.t('Ambos', 'Both')
      : k === 'sale'
        ? this.t('Cliente', 'Customer')
        : this.t('Proveedor', 'Supplier');
  settlement = (a: Pick<Account, 'kind' | 'balance' | 'paid'>) =>
    a.kind === 'sale'
      ? !a.balance
        ? this.t('Cobrada', 'Collected')
        : a.paid
          ? this.t('Cobro parcial', 'Part collected')
          : this.t('Pendiente de cobro', 'Awaiting collection')
      : !a.balance
        ? this.t('Pagada', 'Paid')
        : a.paid
          ? this.t('Pago parcial', 'Part paid')
          : this.t('Pendiente de pago', 'Awaiting payment');
  status = (a: Account) =>
    !a.balance
      ? this.t('Saldada', 'Settled')
      : a.due < this.day()
        ? this.t('Vencida', 'Overdue')
        : a.due === this.day()
          ? this.t('Vence hoy', 'Due today')
          : this.date(a.due);
  message = (key: string) =>
    (
      ({
        operation: this.t(
          'La operación no coincide con el lote.',
          'Operation does not match this batch.',
        ),
        missing: this.t('Faltan columnas.', 'Missing columns.'),
        structure: this.t(
          'Revisá columnas, separadores y cantidad de filas (1–5000).',
          'Check columns, separators and row count (1–5000).',
        ),
        taxes: this.t(
          'Elegí un IVA y no repitas impuestos.',
          'Choose one VAT rate and avoid duplicate taxes.',
        ),
        export: this.t('No se pudo generar el Excel.', 'Excel export failed.'),
        invalid: this.t(
          'Revisá los campos obligatorios.',
          'Check required fields.',
        ),
        conflict: this.t(
          'Los datos cambiaron. Recargá antes de continuar.',
          'Data changed. Reload before continuing.',
        ),
        amount: this.t(
          'Revisá el monto y el separador decimal.',
          'Check amount and decimal separator.',
        ),
        contact: this.t(
          'Elegí un contacto activo del rol correspondiente.',
          'Choose an active contact with the correct role.',
        ),
        active: this.t(
          'Hay borradores o saldos pendientes.',
          'Open drafts or balances exist.',
        ),
        number: this.t('Punto o número inválido.', 'Invalid branch or number.'),
        date: this.t('Revisá las fechas.', 'Check dates.'),
        duplicate: this.t(
          'Número o código duplicado.',
          'Duplicate number or code.',
        ),
        worker: this.t(
          'No se pudo iniciar la demo local. Usá localhost o HTTPS y permití service workers.',
          'Local demo requires HTTPS or localhost and service workers.',
        ),
      }) as Record<string, string>
    )[key] ||
    this.t(
      'No se pudo guardar o leer en este navegador.',
      'Could not read or save data in this browser.',
    );
  constructor() {
    this.media.onchange = (e) => this.system.set(e.matches);
    merge(interval(30000), fromEvent(window, 'focus')).subscribe(() =>
      this.day.set(today()),
    );
    this.channel.onmessage = (e) => {
      if (e.data === this.space()) this.error.set('conflict');
    };
  }
  async init() {
    try {
      await start();
      this.db.set(await request(this.space()));
      this.ready.set(true);
    } catch {
      this.error.set('worker');
    }
  }
  async save(action: Command | { op: 'reset' }) {
    if (this.busy()) return false;
    this.busy.set(true);
    this.error.set('');
    try {
      this.db.set(
        await request(this.space(), { action, revision: this.db().revision }),
      );
      this.channel.postMessage(this.space());
      return true;
    } catch (e) {
      this.error.set((e as Error).message);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
