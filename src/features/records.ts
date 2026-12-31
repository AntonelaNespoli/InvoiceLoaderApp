import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
import {
  type Batch,
  type Account,
  type Contact,
  type Kind,
  total,
} from '../domain/ledger';
import { Exporter, type Sheet } from './export';
import { Hint } from '../shared/hint';
import { HostListener, ElementRef } from '@angular/core';

@Component({
  providers: [Exporter],
  imports: [Hint, FormsModule],
  templateUrl: 'records.html',
})
export class Records {
  route = inject(ActivatedRoute);
  router = inject(Router);
  s = inject(Session);
  w = inject(Windows);
  path = this.route.snapshot.routeConfig!.path!;
  t = this.s.t;
  money = this.s.money;
  total = total;
  params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  param = (key: string) => this.params().get(key) || '';
  kind: Kind | '' =
    this.path === 'in' ? 'sale' : this.path === 'out' ? 'purchase' : '';
  history = computed(
    () =>
      this.path === 'invoices' && !this.param('batch') && !this.param('mode'),
  );

  term = computed(() => this.param('q').toLowerCase());
  matches = (value: string) => value.toLowerCase().includes(this.term());
  selected = signal(new Set<string>());
  notice = signal('');
  exporter = inject(Exporter);
  expanded = false;
  host = inject(ElementRef);
  @HostListener('document:pointerdown', ['$event.target'])
  @HostListener('document:focusin', ['$event.target'])
  outside(el: EventTarget | null) {
    if (!(el instanceof Node)) return;
    if (!this.host.nativeElement.querySelector('.states')?.contains(el))
      this.expanded = false;
  }
  @HostListener('document:keydown.escape')
  escape() {
    if (this.expanded) {
      this.expanded = false;
      this.host.nativeElement.querySelector('.states button').focus();
    }
  }
  states = computed(() => this.param('status').split(',').filter(Boolean));
  statusOptions = computed(() => {
    const k = this.kind || this.param('kind');
    return [
      ...(['sale', 'purchase'] as const)
        .filter((v) => !k || v === k)
        .flatMap((v) =>
          ['open', 'partial', 'paid'].map((code, i) => ({
            key: v + '-' + code,
            label: this.s.settlement({
              kind: v,
              balance: i === 2 ? 0 : 1,
              paid: i === 0 ? 0 : 1,
            }),
          })),
        ),
      { key: 'late', label: this.t('Vencida', 'Overdue') },
    ];
  });
  changeStatus(id: string) {
    const set = new Set(this.states());
    if (set.has(id)) set.delete(id);
    else set.add(id);
    this.update('status', [...set].join(','));
  }
  statusLabel = computed(() => {
    const ids = this.states();
    return ids.length > 1
      ? ids.length + this.t(' seleccionados', ' selected')
      : this.statusOptions().find((v) => v.key === ids[0])?.label ||
          this.t('Todos', 'All');
  });
  roles = ['sale', 'purchase', 'both'] as const;
  kinds = ['sale', 'purchase'] as const;
  contacts = computed(() =>
    this.s
      .db()
      .contacts.filter(
        (c) =>
          (!c.archived || this.param('archived')) &&
          (!this.param('role') || c.role === this.param('role')) &&
          this.matches([c.id, c.name, c.email].join(' ')),
      ),
  );
  balances = computed(() => {
    const map = new Map<string, Record<Kind, number>>();
    for (const a of this.s.rows()) {
      const v = map.get(a.contact) || { sale: 0, purchase: 0 };
      v[a.kind] += a.balance;
      map.set(a.contact, v);
    }
    return map;
  });
  contactName = computed(
    () =>
      this.s.db().contacts.find((c) => c.id === this.param('contact'))?.name,
  );
  historyOf(contact: string, kind?: Kind) {
    this.router.navigate(['/invoices'], {
      queryParams: {
        contact,
        kind,
        status: kind ? kind + '-open,' + kind + '-partial' : null,
        returnQ: this.param('q'),
        returnRole: this.param('role'),
        returnArchived: this.param('archived'),
      },
    });
  }
  backContacts() {
    this.router.navigate(['/contacts'], {
      queryParams: {
        q: this.param('returnQ'),
        role: this.param('returnRole'),
        archived: this.param('returnArchived'),
      },
    });
  }
  async archive(c: Contact) {
    if (
      await this.s.save({
        op: 'contact',
        contact: { ...c, archived: !c.archived },
        edit: true,
      })
    )
      this.w.notify(
        c.archived
          ? this.t('Contacto reactivado', 'Contact restored')
          : this.t('Contacto archivado', 'Contact archived'),
      );
  }
  draftTotal = (batch: Batch) =>
    batch.lines.reduce((n, line) => n + total(line), 0);
  drafts = computed(() => this.s.db().batches.filter((b) => !b.confirmed));
  all = computed(() =>
    this.s
      .rows()
      .filter(
        (a) =>
          (!this.kind || a.kind === this.kind) &&
          (!this.param('batch') || a.batch === this.param('batch')),
      ),
  );
  sorted = computed(() =>
    this.kind
      ? [...this.all()].sort((a, b) => a.due.localeCompare(b.due))
      : this.all(),
  );
  dateMatches = (date: string) =>
    (!this.param('start') || date >= this.param('start')) &&
    (!this.param('end') || date <= this.param('end'));
  filtered = computed(() => {
    const states = this.states().filter((x) => x !== 'late');
    return this.sorted().filter(
      (a) =>
        (!this.param('kind') || a.kind === this.param('kind')) &&
        (!this.param('contact') || a.contact === this.param('contact')) &&
        this.matches(
          [a.name, a.title, a.point + '-' + a.number, a.contact].join(' '),
        ) &&
        this.dateMatches(this.kind ? a.due : a.issued) &&
        (!states.length ||
          states.includes(
            a.kind + '-' + (!a.balance ? 'paid' : a.paid ? 'partial' : 'open'),
          )) &&
        (!this.states().includes('late') ||
          (a.balance && a.due < this.s.day())),
    );
  });
  headers = (group: boolean) =>
    group
      ? this.t(
          ['Lote', 'Operación', 'Facturas', 'Estado', 'Total', 'Saldo'],
          ['Batch', 'Type', 'Invoices', 'Status', 'Total', 'Balance'],
        )
      : this.t(
          [
            'Contacto',
            'Operación',
            'Factura',
            'Emisión',
            'Vencimiento',
            'Estado',
            'Total',
            'Saldo',
          ],
          [
            'Contact',
            'Type',
            'Invoice',
            'Issued',
            'Due',
            'Status',
            'Total',
            'Balance',
          ],
        );
  cells(rows: Account[], group: boolean) {
    const a = rows[0],
      sign = !this.kind && a.kind === 'purchase' ? -1 : 1;
    let state = rows.some((x) => this.s.settlement(x) !== this.s.settlement(a))
      ? this.t('Mixto', 'Mixed')
      : this.s.settlement(a);
    if (rows.some((x) => x.balance && x.due < this.s.day()))
      state += this.t(' · Vencida', ' · Overdue');
    else if (rows.some((x) => x.balance && x.due === this.s.day()))
      state += this.t(' · Vence hoy', ' · Due today');
    return [
      ...(group
        ? [a.title, this.s.kind(a.kind), rows.length]
        : [
            a.name || a.contact,
            this.s.kind(a.kind),
            a.point + '-' + a.number,
            a.issued,
            a.due,
          ]),
      state,
      sign * rows.reduce((n, x) => n + total(x), 0),
      sign * rows.reduce((n, x) => n + x.balance, 0),
    ];
  }
  sort(i: number) {
    const v = String(i + 1);
    this.update(
      'sort',
      this.param('sort') === v
        ? '-' + v
        : this.param('sort') === '-' + v
          ? ''
          : v,
    );
  }
  direction(i: number) {
    const n = Number(this.param('sort'));
    return Math.abs(n) === i + 1
      ? n > 0
        ? 'ascending'
        : 'descending'
      : 'none';
  }
  groups = computed(() => {
    const map = new Map<string, Account[]>();
    for (const a of this.filtered()) {
      const id = this.history() ? a.batch : a.id;
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(a);
    }
    return Array.from(map, ([id, rows]) => ({
      id,
      a: rows[0],
      rows,
      cells: this.cells(rows, this.history()),
    })).sort((a, b) => {
      const n = Number(this.param('sort')),
        i = Math.abs(n) - 1;
      if (!n || !Number.isInteger(i) || i >= a.cells.length) return 0;
      const x = a.cells[i],
        y = b.cells[i];
      return (
        Math.sign(n) *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), this.s.lang(), {
              numeric: true,
            }))
      );
    });
  });
  page = computed(() =>
    Math.max(
      1,
      Math.min(
        Number(this.param('page')) || 1,
        Math.ceil(this.groups().length / 8),
      ),
    ),
  );
  visible = computed(() =>
    this.groups().slice((this.page() - 1) * 8, this.page() * 8),
  );
  pages = computed(() => Math.max(1, Math.ceil(this.groups().length / 8)));
  marked = computed(() =>
    this.groups()
      .filter((g) => this.selected().has(g.id))
      .reduce((n, g) => n + g.rows.length, 0),
  );
  sums = computed(() => {
    const result = { sale: 0, purchase: 0 };
    for (const a of this.filtered()) result[a.kind] += a.balance;
    return result;
  });
  hasFilters = computed(() =>
    ['kind', 'status', 'q', 'start', 'end', 'contact'].some((k) =>
      this.param(k),
    ),
  );
  partialPage = computed(
    () =>
      !this.allPage() && this.visible().some((g) => this.selected().has(g.id)),
  );
  allPage = computed(
    () =>
      this.visible().length > 0 &&
      this.visible().every((g) => this.selected().has(g.id)),
  );
  update(key: string, value: string | number) {
    if (!['page', 'sort'].includes(key) && this.selected().size) {
      this.selected.set(new Set());
      this.notice.set(this.t('Selección limpiada', 'Selection cleared'));
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: {
        page: null,
        ...(key === 'kind' ? { status: null } : {}),
        [key]: value || null,
      },
      replaceUrl: key === 'q',
    });
  }
  open(a: Account) {
    if (this.history()) {
      this.choose(false);

      this.router.navigate(['/invoices'], {
        queryParamsHandling: 'merge',
        queryParams: { batch: a.batch, page: null, sort: null },
      });
    } else this.w.open({ type: 'detail', row: a });
  }
  toggle(id?: string) {
    const ids = new Set(this.selected()),
      on = id ? ids.has(id) : this.allPage();
    for (const k of id ? [id] : this.visible().map((g) => g.id))
      if (on) ids.delete(k);
      else ids.add(k);
    this.selected.set(ids);
  }
  choose(all: boolean) {
    this.selected.set(new Set(all ? this.groups().map((g) => g.id) : []));
    this.notice.set('');
  }
  clear() {
    this.router.navigate([this.path]);
    this.choose(false);
  }
  newBatch() {
    this.w.open({ type: 'edit', kind: 'sale' });
  }
  title() {
    return this.path === 'contacts'
      ? this.t('Contactos', 'Contacts')
      : this.kind === 'sale'
        ? this.t('Por cobrar', 'Receivables')
        : this.kind === 'purchase'
          ? this.t('Por pagar', 'Payables')
          : this.param('batch')
            ? this.all()[0]?.title
            : this.t('Facturas', 'Invoices');
  }
  download(selection: boolean) {
    const groups = this.groups().filter(
      (g) => !selection || this.selected().has(g.id),
    );
    const sheet = (group: boolean): Sheet => ({
      name: group ? this.t('Lotes', 'Batches') : this.t('Facturas', 'Invoices'),
      headers: this.headers(group),
      rows: group
        ? groups.map((g) => g.cells)
        : groups.flatMap((g) => g.rows.map((a) => this.cells([a], false))),
      amounts: group ? [4, 5] : [6, 7],
      dates: group ? [] : [3, 4],
    });
    void this.exporter.download(
      this.history() ? [sheet(true), sheet(false)] : [sheet(false)],
    );
  }
}
