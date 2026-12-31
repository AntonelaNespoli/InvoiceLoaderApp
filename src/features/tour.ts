import { Component, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
const due = '/in?status=sale-open,sale-partial';
const steps = [
  [
    '/home',
    '.metrics article',
    'Los saldos son de hoy. El flujo neto corresponde al período elegido.',
    'Balances are current. Net cash flow covers the selected period.',
  ],
  [
    '/invoices',
    '[data-new]',
    'En Nueva factura elegí Venta a cliente, seleccioná el cliente y completá los datos.',
    'Choose New invoice, select Customer sale, pick a customer and enter the details.',
  ],
  [
    due,
    'tr.item td:nth-child(2)',
    'Acá aparecen ventas con saldo. Buscá la factura por número.',
    'These sales have outstanding balances. Search by invoice number.',
  ],
  [
    due,
    'tr.item button',
    'Con Ver podés registrar un cobro parcial. Si te deben $100 y cobrás $40, quedan $60.',
    'Use View to record a partial receipt. Collecting $40 on $100 leaves $60 outstanding.',
  ],
  [
    '/home',
    '#flow',
    'Esos $40 suman a los ingresos del período del cobro y reducen el saldo por cobrar.',
    'That $40 increases income in the receipt period and reduces receivables.',
  ],
  [
    '/invoices',
    '[data-export]',
    'Marcá las filas y elegí Exportar selección para llevarlas a Excel.',
    'Check rows and choose Export selection to save them to Excel.',
  ],
];
@Component({
  selector: 'fin-tour',
  host: { '(document:keydown.escape)': 'escape()' },
  template: ` @if (w.tour() >= 0) {
    <aside class="tour talk" aria-live="polite">
      <div class="row">
        <img src="tique.svg" alt="" width="42" /><b
          >Tique · {{ w.tour() + 1 }} / {{ steps.length }}</b
        ><button
          class="push"
          [attr.aria-label]="t('Cerrar recorrido', 'Close tour')"
          (click)="w.tour.set(-1)"
        >
          ×
        </button>
      </div>
      <p>{{ t(steps[w.tour()][2], steps[w.tour()][3]) }}</p>
      <div class="row">
        <button [disabled]="!w.tour()" (click)="move(-1)">
          {{ t('Anterior', 'Back') }}
        </button>
        <button class="primary push" (click)="move(1)">
          {{
            w.tour() === steps.length - 1
              ? t('Terminar', 'Finish')
              : t('Siguiente', 'Next')
          }}
        </button>
      </div>
    </aside>
  }`,
})
export class Tour {
  w = inject(Windows);
  router = inject(Router);
  t = inject(Session).t;
  steps = steps;
  escape() {
    if (!this.w.current()) this.w.tour.set(-1);
  }
  move(delta: number) {
    const i = this.w.tour() + delta;
    if (i === steps.length) {
      this.w.tour.set(-1);
      void this.router.navigateByUrl('/home');
    } else this.w.tour.set(i);
  }
  constructor() {
    effect((clean) => {
      const i = this.w.tour();
      if (i < 0) return;
      let live = true,
        target: Element | null = null;
      clean(() => {
        live = false;
        target?.classList.remove('spotlight');
      });
      const [path, selector] = steps[i];
      untracked(() =>
        this.router.navigateByUrl(path).then(() =>
          requestAnimationFrame(() => {
            if (!live) return;
            target =
              document.querySelector(selector) ?? document.querySelector('h1');
            target?.classList.add('spotlight');
            target?.scrollIntoView({ block: 'center', inline: 'center' });
            const bottom = target?.getBoundingClientRect().bottom,
              top = document
                .querySelector('.tour')
                ?.getBoundingClientRect().top;
            if (bottom && top && bottom > top - 12)
              window.scrollBy(0, bottom - top + 12);
          }),
        ),
      );
    });
  }
}
