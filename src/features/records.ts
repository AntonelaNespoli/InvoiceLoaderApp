import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
import { type Account, type Kind, total } from '../domain/ledger';
import { request } from '../api/local';

@Component({ imports: [FormsModule], templateUrl: 'records.html' })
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
  moves = computed(() => this.param('mode') === 'moves');
  term = computed(() => this.param('q').toLowerCase());
  matches = (value: string) => value.toLowerCase().includes(this.term());
  selected = signal(new Set<string>());
  notice = signal('');
  exporting = signal(false);
  report = signal(false);
  worker?: Worker;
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
  sorted = computed(() => {
    const order = this.param('sort');
    return [...this.all()].sort((a, b) =>
      order === 'amount'
        ? total(b) - total(a)
        : order === 'balance'
          ? b.balance - a.balance
          : order === 'issued'
            ? b.issued.localeCompare(a.issued)
            : a.due.localeCompare(b.due),
    );
  });
  dateMatches = (date: string) =>
    (!this.param('start') || date >= this.param('start')) &&
    (!this.param('end') || date <= this.param('end'));
  movements = computed(() => {
    const map = new Map(this.all().map((a) => [a.id, a]));
    return this.s
      .db()
      .moves.filter(
        (m) =>
          !m.reason &&
          map.has(m.line) &&
          this.dateMatches(m.date) &&
          (!this.param('kind') || map.get(m.line)?.kind === this.param('kind')),
      );
  });
  filtered = computed(() => {
    const status = this.param('status');
    const rows = this.sorted().filter(
      (a) =>
        (!this.param('kind') || a.kind === this.param('kind')) &&
        this.matches(
          [a.name, a.title, a.point + '-' + a.number, a.contact].join(' '),
        ) &&
        this.dateMatches(this.kind ? a.due : a.issued) &&
        (!status ||
          (status === 'open'
            ? a.balance > 0
            : status === 'paid'
              ? !a.balance
              : status === 'partial'
                ? a.paid && a.balance
                : a.balance && a.due < this.s.day())),
    );
    if (!this.history()) return rows;
    const groups = new Set(rows.map((a) => a.batch));
    return this.sorted().filter((a) => groups.has(a.batch));
  });
  movementRows = computed(() => {
    const map = new Map(this.all().map((a) => [a.id, a]));
    return this.movements().map((m) => ({ m, a: map.get(m.line)! }));
  });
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
      sum: this.sum(rows),
    }));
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
  marked = computed(() =>
    this.filtered().filter((a) =>
      this.selected().has(this.history() ? a.batch : a.id),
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
  sum = (rows: Account[]) =>
    rows.reduce((n, a) => n + (this.kind ? a.balance : total(a)), 0);
  update(key: string, value: string | number) {
    if (!['page', 'sort'].includes(key) && this.selected().size) {
      this.selected.set(new Set());
      this.notice.set(this.t('Selección limpiada', 'Selection cleared'));
    }
    this.report.set(false);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: { page: null, [key]: value || null },
      replaceUrl: key === 'q',
    });
  }
  open(a: Account) {
    if (this.history()) {
      this.choose(false);
      this.report.set(false);
      this.router.navigate(['/invoices'], { queryParams: { batch: a.batch } });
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
    this.report.set(false);
  }
  newBatch() {
    this.w.open({ type: 'edit', kind: 'sale' });
  }
  title() {
    return this.moves()
      ? this.t('Movimientos', 'Activity')
      : this.path === 'contacts'
        ? this.t('Contactos', 'Contacts')
        : this.kind === 'sale'
          ? this.t('Por cobrar', 'Receivables')
          : this.kind === 'purchase'
            ? this.t('Por pagar', 'Payables')
            : this.param('batch')
              ? this.all()[0]?.title
              : this.t('Facturas', 'Invoices');
  }
  options = computed(() =>
    [
      { name: this.t('Seleccionados', 'Selected'), rows: this.marked() },
      {
        name: this.t('Todos los resultados', 'All results'),
        rows: this.filtered(),
      },
      ...(this.filtered().length === this.sorted().length
        ? []
        : [
            {
              name: this.t('Todos los registros', 'All records'),
              rows: this.sorted(),
            },
          ]),
    ].map((o) => ({ ...o, count: new Set(o.rows.map((a) => a.batch)).size })),
  );
  async download(index: number) {
    const option = this.options()[index];
    this.exporting.set(true);
    this.notice.set('');
    try {
      const db = this.s.db();
      if ((await request(this.s.space())).revision !== db.revision) {
        this.s.error.set('conflict');
        return;
      }
      const worker = (this.worker = new Worker(
        new URL('./report.worker', import.meta.url),
        { type: 'module' },
      ));
      worker.onerror = () => this.fail();
      worker.onmessage = ({ data }) => {
        if (!data) return this.fail();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(
          new Blob([data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
        );
        a.download = 'finora-' + this.path + '-' + this.s.day() + '.xlsx';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        this.stop();
      };
      worker.postMessage({
        rows: option.rows,
        moves: this.kind ? db.moves : [],
        lang: this.s.lang(),
        scope: option.name,
        date: this.s.day(),
        source: this.title(),
        space: this.s.space(),
        filters:
          index === 2
            ? '—'
            : ['q', 'kind', 'status', 'start', 'end']
                .map(this.param)
                .filter(Boolean)
                .join(' · '),
      });
    } catch {
      this.fail();
    } finally {
      if (!this.worker) this.exporting.set(false);
    }
  }
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
    this.exporting.set(false);
    this.report.set(false);
  }
  fail() {
    this.stop();
    this.notice.set(
      this.t(
        'No se pudo exportar. Probá con menos filas.',
        'Export failed. Try fewer rows.',
      ),
    );
  }
  ngOnDestroy() {
    this.stop();
  }
}
