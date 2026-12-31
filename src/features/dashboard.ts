import { Activity } from './activity';
import { Hint } from '../shared/hint';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
import { shift, total, type Kind } from '../domain/ledger';
echarts.use([
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  SVGRenderer,
]);
@Component({
  imports: [Hint, Activity, NgxEchartsDirective, FormsModule],
  providers: [provideEchartsCore({ echarts })],
  templateUrl: 'dashboard.html',
})
export class Dashboard {
  total = total;
  hasActivity = (b: { values: number[] }) => b.values.some(Boolean);
  s = inject(Session);
  w = inject(Windows);
  router = inject(Router);
  t = this.s.t;
  money = this.s.money;
  recent = signal(false);
  from = this.s.from;
  range(n: number) {
    this.from.set(
      n ? shift(this.s.day(), 1 - n) : this.s.day().slice(0, 8) + '01',
    );
    this.to.set(this.s.day());
  }
  selected(n: number) {
    return (
      this.to() === this.s.day() &&
      this.from() ===
        (n ? shift(this.s.day(), 1 - n) : this.s.day().slice(0, 8) + '01')
    );
  }

  to = this.s.to;
  valid = computed(
    () =>
      !!this.from() &&
      this.from() <= this.to() &&
      this.to() <= this.s.day() &&
      this.from() >= '1900-01-01',
  );
  agenda = computed(() =>
    this.s
      .rows()
      .filter((a) => a.balance)
      .sort((a, b) => a.due.localeCompare(b.due)),
  );
  amounts = computed(() => {
    const rows = this.s.rows();
    return (['sale', 'purchase'] as Kind[]).map((kind) => {
      const all = rows.filter((a) => a.kind === kind);
      const pending = all.filter((a) => a.balance);
      return {
        balance: pending.reduce((n, a) => n + a.balance, 0),
        count: pending.length,
        overdue: pending
          .filter((a) => a.due < this.s.day())
          .reduce((n, a) => n + a.balance, 0),
        volume: all
          .filter((a) => a.issued >= this.from() && a.issued <= this.to())
          .reduce((n, a) => n + total(a), 0),
      };
    });
  });
  buckets = computed(() => {
    const buckets: { start: string; end: string; values: number[] }[] = [];
    if (!this.valid()) return buckets;
    const monthly = shift(this.from(), 30) < this.to();
    const byId = new Map(this.s.rows().map((a) => [a.id, a.kind]));
    const index = new Map<string, number[]>();
    for (let start = this.from(); start <= this.to();) {
      let end = monthly
        ? shift(shift(start.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)
        : start;
      if (end > this.to()) end = this.to();
      const values = [0, 0];
      index.set(start.slice(0, monthly ? 7 : 10), values);
      buckets.push({ start, end, values });
      start = shift(end, 1);
    }
    for (const m of this.s.db().moves) {
      if (m.reason || m.date < this.from() || m.date > this.to()) continue;
      const pair = index.get(m.date.slice(0, monthly ? 7 : 10));
      if (pair) pair[byId.get(m.line) === 'sale' ? 0 : 1] += m.amount;
    }
    return buckets;
  });
  flow = computed(() =>
    this.buckets().reduce((n, d) => n + d.values[0] - d.values[1], 0),
  );
  hidden = signal<boolean[]>([false, false]);
  visibility(selected: Record<string, boolean>) {
    this.hidden.set(
      [this.t('Ingresos', 'Income'), this.t('Egresos', 'Expenses')].map(
        (name) => selected[name] === false,
      ),
    );
  }
  options = computed(() => {
    const color = this.s.dark() ? '#f4f2ff' : '#26263c';
    return {
      animation: false,
      grid: { left: 8, right: 14, top: 40, bottom: 10, containLabel: true },
      legend: {
        top: 0,
        textStyle: { color },
        selected: {
          [this.t('Ingresos', 'Income')]: !this.hidden()[0],
          [this.t('Egresos', 'Expenses')]: !this.hidden()[1],
        },
      },
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        valueFormatter: (n: number) => this.money(n),
      },
      xAxis: {
        type: 'category',
        data: this.buckets().map((d) =>
          d.start === d.end ? d.start : d.start + ' – ' + d.end,
        ),
        axisLabel: {
          color,
          hideOverlap: true,
          formatter: (label: string) =>
            label.includes(' – ') ? label.slice(0, 7) : label.slice(5),
        },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color,
          formatter: (n: number) =>
            new Intl.NumberFormat(this.t('es-AR', 'en-US'), {
              notation: 'compact',
            }).format(n / 100),
        },
      },
      series: [this.t('Ingresos', 'Income'), this.t('Egresos', 'Expenses')].map(
        (name, i) => ({
          name,
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: {
            color: i ? '#008b78' : this.s.dark() ? '#999cff' : '#5354cf',
            decal: i
              ? { dashArrayX: [1, 0], dashArrayY: [3, 3], color: '#79f7cb99' }
              : undefined,
          },
          data: this.buckets().map((d) => d.values[i]),
        }),
      ),
    };
  });
  go(path: string, kind = '', mode = '') {
    this.router.navigate([path], {
      queryParams: mode
        ? { start: this.from(), end: this.to(), kind, mode }
        : {},
    });
  }
}
