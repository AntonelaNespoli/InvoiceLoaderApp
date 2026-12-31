import {
  Component,
  computed,
  inject,
  input,
  viewChild,
  ElementRef,
} from '@angular/core';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
import { Exporter } from './export';
import type { Account, Movement } from '../domain/ledger';

type Day = {
  date: string;
  income: number;
  expenses: number;
  entries: { a: Account; m: Movement }[];
};
@Component({
  selector: 'fin-activity',
  providers: [Exporter],
  template: ` <dialog
    #dialog
    class="win large"
    aria-labelledby="activity-title"
  >
    <div class="title" id="activity-title">
      {{ t('Movimientos', 'Transactions') }} · ARS<button
        class="push"
        (click)="dialog.close()"
        [attr.aria-label]="t('Cerrar', 'Close')"
      >
        ×
      </button>
    </div>
    <div class="content">
      <div class="row">
        {{ start() }} → {{ end() }}
        <button
          class="push"
          [disabled]="exporter.busy() || !days().length"
          (click)="download()"
        >
          Excel ↓
        </button>
      </div>
      <div class="paper row">
        @for (n of totals(); track $index) {
          <b>{{ headers()[$index + 1] }} {{ s.money(n) }}</b>
        }
      </div>
      @for (d of days(); track d.date) {
        <details [open]="expanded === d.date">
          <summary>
            <span class="day">
              <b>{{ s.date(d.date) }}</b>
              <span class="sale"
                >{{ headers()[1] }} {{ s.money(d.income) }}</span
              >
              <span class="purchase"
                >{{ headers()[2] }} {{ s.money(d.expenses) }}</span
              >
              <span
                >{{ headers()[3] }} {{ s.money(d.income - d.expenses) }}</span
              >
            </span>
          </summary>
          @for (e of d.entries; track e.m.id) {
            <div class="row entry">
              {{ e.a.name }} · {{ e.a.point }}-{{ e.a.number }} ·
              {{ headers()[e.a.kind === 'sale' ? 1 : 2] }}
              {{ s.money(e.m.amount) }}
              <button
                class="push"
                (click)="
                  w.open({ type: 'detail', row: e.a, fromSummary: true })
                "
              >
                {{ t('Ver factura', 'View invoice') }}
              </button>
            </div>
          }
        </details>
      } @empty {
        <p>{{ t('Sin movimientos', 'No transactions') }}</p>
      }
      @if (s.error()) {
        <p class="error">{{ s.message(s.error()) }}</p>
      }
    </div>
  </dialog>`,
})
export class Activity {
  s = inject(Session);
  w = inject(Windows);
  t = this.s.t;
  exporter = inject(Exporter);
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  start = input.required<string>();
  end = input.required<string>();
  expanded = '';
  headers = computed(() =>
    this.t(
      ['Fecha', 'Ingresos', 'Egresos', 'Neto'],
      ['Date', 'Income', 'Expenses', 'Net'],
    ),
  );
  days = computed(() => {
    const map = new Map<string, Day>(),
      invoices = new Map(this.s.rows().map((a) => [a.id, a]));
    for (const m of this.s.db().moves) {
      const a = invoices.get(m.line);
      if (!a || m.reason || m.date < this.start() || m.date > this.end())
        continue;
      const d: Day = map.get(m.date) ?? {
        date: m.date,
        income: 0,
        expenses: 0,
        entries: [],
      };
      d.entries.push({ m, a });
      d[a.kind === 'sale' ? 'income' : 'expenses'] += m.amount;
      map.set(m.date, d);
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
  });
  totals = computed(() =>
    this.days().reduce(
      (s, d) => [
        s[0] + d.income,
        s[1] + d.expenses,
        s[2] + d.income - d.expenses,
      ],
      [0, 0, 0],
    ),
  );
  show(date = '') {
    this.expanded = date;
    const el = this.dialog().nativeElement;
    el.showModal();
    requestAnimationFrame(() => {
      const details = el.querySelectorAll('details');
      el.querySelector('.content')?.scrollTo(0, 0);
      details.forEach((d, i) => {
        d.open = this.days()[i]?.date === date;
        if (d.open) d.scrollIntoView({ block: 'nearest' });
      });
    });
  }
  download() {
    void this.exporter.download([
      {
        name: this.t('Movimientos', 'Transactions'),
        headers: this.headers(),
        rows: [
          ...this.days().map((d) => [
            d.date,
            d.income,
            d.expenses,
            d.income - d.expenses,
          ]),
          ['Total', ...this.totals()],
        ],
        dates: [0],
        amounts: [1, 2, 3],
      },
    ]);
  }
}
