import { Component, computed, inject, signal, output } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '../shared/session';
import { Windows } from '../shared/windows';
import type { Account, Kind } from '../domain/ledger';
interface Topic {
  title: string;
  text: string;
  path?: string;
}
@Component({
  selector: 'fin-guide',
  template: ` <div class="buddy">
      <img src="tique.svg" width="105" alt="" />
    </div>
    <div class="talk">
      {{
        t(
          '¡Hola! Soy Tique. ¿Qué querés explorar?',
          'Hi! I’m Tique. What would you like to explore?'
        )
      }}
    </div>
    <div class="row">
      @for (
        name of t(
          ['Aprender', 'Mis finanzas', 'Detrás de Finora'],
          ['Learn', 'My finances', 'Behind Finora']
        );
        track $index
      ) {
        <button
          [class.on]="section() === $index"
          (click)="select($index); questions.scrollTop = 0"
        >
          {{ name }}
        </button>
      }
    </div>
    <div class="questions" #questions>
      @for (q of topics()[section()]; track q.title) {
        <section #entry>
          <button
            [class.on]="active === q.title"
            [attr.aria-expanded]="active === q.title"
            (click)="show(q, entry)"
          >
            @if (w.read.has(q.title)) {
              <b class="sale">✓</b>
            }
            {{ q.title
            }}<span class="push">{{ active === q.title ? '▴' : '▾' }}</span>
          </button>
          @if (active === q.title) {
            <div class="talk">
              {{ q.text }}
              @if (q.path) {
                <br /><button class="link" (click)="follow(q.path)">
                  {{ t('Ver detalle', 'See details') }} →
                </button>
              }
            </div>
          }
        </section>
      }
    </div>
    <button class="primary" (click)="close.emit(); w.tour.set(0)">
      {{ t('Mostrame cómo funciona', 'Show me around') }}
    </button>`,
})
export class Guide {
  s = inject(Session);
  w = inject(Windows);
  router = inject(Router);
  t = this.s.t;
  close = output();
  section = signal(/^\/(home|in|out)(\?|$)/.test(this.router.url) ? 1 : 0);
  active = '';
  select(i: number) {
    this.section.set(i);
    this.active = '';
  }
  show(q: Topic, entry: HTMLElement) {
    this.active = this.active === q.title ? '' : q.title;
    this.w.read.add(q.title);
    requestAnimationFrame(() => entry.scrollIntoView({ block: 'nearest' }));
  }
  follow(path: string) {
    this.close.emit();
    void this.router.navigateByUrl(path);
  }
  topics = computed<Topic[][]>(() => {
    const t = this.t,
      m = this.s.money,
      a = this.s.rows(),
      day = this.s.day();
    const due = (k: Kind, rows: Account[] = a) =>
      rows.reduce((n, r) => n + (r.kind === k ? r.balance : 0), 0);
    const pair = (rows: Account[]) =>
      t('Por cobrar ', 'Receivables ') +
      m(due('sale', rows)) +
      t(' · Por pagar ', ' · Payables ') +
      m(due('purchase', rows));
    const late = a.filter((r) => r.due < day && r.balance);
    const debt = new Map<string, number>(),
      kinds = new Map(a.map((x) => [x.id, x.kind]));
    for (const r of a)
      if (r.balance && r.kind === 'sale')
        debt.set(r.contact, (debt.get(r.contact) || 0) + r.balance);
    const top = [...debt].sort((x, y) => y[1] - x[1])[0];
    const flow = this.s
      .db()
      .moves.filter(
        (x) => !x.reason && x.date >= this.s.from() && x.date <= this.s.to(),
      )
      .reduce(
        (n, x) => n + (kinds.get(x.line) === 'sale' ? 1 : -1) * x.amount,
        0,
      );
    const q = (
      es: string,
      en: string,
      answer: string,
      english: string,
      path?: string,
    ) => ({ title: t(es, en), text: t(answer, english), path });
    return [
      [
        q(
          '¿Por dónde empiezo?',
          'Where should I start?',
          'Finora organiza comprobantes ya emitidos. Probá el recorrido guiado con los datos de ejemplo.',
          'Track existing invoices. Try the guided tour with demo data.',
          '/home',
        ),
        q(
          '¿Venta o compra?',
          'Sale or purchase?',
          'En Nueva factura elegí venta si le facturaste a un cliente, o compra si recibiste la factura de un proveedor.',
          'In New invoice choose sale for a client or purchase for a supplier invoice.',
          '/invoices',
        ),
        q(
          '¿Cómo cargo un lote?',
          'How do I enter a batch?',
          'En Nuevo lote podés combinar contactos, siempre de una misma operación. Un borrador no cambia saldos. Mixto indica distintas situaciones de pago.',
          'Use New batch for several contacts of one type. Drafts do not affect balances. Mixed means different settlement states.',
          '/invoices',
        ),
        q(
          '¿Por qué falla mi CSV?',
          'Why did my CSV fail?',
          'Descargá la plantilla. Usá punto y coma, fecha AAAA-MM-DD, coma decimal y códigos activos. Revisá la fila marcada antes de reintentar.',
          'Use the template, semicolons, YYYY-MM-DD, decimal commas and active codes. Check the flagged row.',
          '/invoices',
        ),
        q(
          '¿Cómo se calculan los impuestos?',
          'How is tax calculated?',
          'Un IVA y percepciones opcionales sobre el mismo neto. Para 100 con IVA 21% e IIBB 3% el total es 124. Son ejemplos.',
          'One VAT rate plus optional levies on net. 100 with 21% VAT and 3% IIBB totals 124. Demo only.',
        ),
        q(
          '¿Cómo registro un cobro parcial?',
          'How do I record a partial receipt?',
          'Abrí Ver en Por cobrar e ingresá menos que el saldo. Revisá y confirmá. El resto sigue pendiente.',
          'Choose View in Receivables, enter less than the balance and confirm.',
          '/in',
        ),
        q(
          '¿Cómo corrijo un movimiento?',
          'How do I correct a payment?',
          'Abrí la factura, elegí Anular y escribí el motivo. El movimiento queda en el historial. Después registrá el importe correcto.',
          'Open the invoice, void the transaction with a reason and record the correct amount. The history remains.',
          '/invoices',
        ),
        q(
          '¿Cómo exporto a Excel?',
          'How do I export?',
          'Marcá filas en varias páginas y elegí Exportar selección. Para exportar todo, limpiá los filtros.',
          'Check rows across pages and choose Export selection. Clear filters to export all.',
          '/invoices',
        ),
        q(
          '¿Cómo consulto un contacto archivado?',
          'How do I find archived contacts?',
          'Activá Ver contactos archivados y abrí Historial. Sus comprobantes siguen disponibles.',
          'Include archived contacts and open History. Their invoices remain available.',
          '/contacts?archived=1',
        ),
        q(
          '¿Demo o espacio personal?',
          'Demo or personal workspace?',
          'Demo trae ejemplos. El espacio personal empieza vacío. Ambos quedan en este navegador. Usá datos ficticios.',
          'Demo includes samples. Personal starts empty. Both live in this browser. Use fictional data.',
        ),
      ],
      [
        {
          title: t('¿Qué vence hoy?', 'Due today?'),
          text: pair(a.filter((x) => x.due === day)),
          path: '/home',
        },
        {
          title: t('¿Qué está vencido?', 'What is overdue?'),
          text: late.length + ' · ' + pair(late),
          path: '/invoices?status=late',
        },
        {
          title: t('¿Cuánto me deben?', 'What am I owed?'),
          text: m(due('sale')),
          path: '/in?status=sale-open,sale-partial',
        },
        {
          title: t('¿Cuánto debo pagar?', 'What do I owe?'),
          text: m(due('purchase')),
          path: '/out?status=purchase-open,purchase-partial',
        },
        {
          title: t('¿Quién me debe más?', 'Largest debtor?'),
          text: top
            ? this.s.db().contacts.find((c) => c.id === top[0])?.name +
              ' · ' +
              m(top[1])
            : t('Sin saldos pendientes', 'No outstanding balances'),
          path: top
            ? '/in?contact=' +
              encodeURIComponent(top[0]) +
              '&status=sale-open,sale-partial'
            : '/in',
        },
        {
          title: t('¿Flujo o posición neta?', 'Net flow or net position?'),
          text:
            (this.s.from() <= this.s.to() && this.s.to() <= day
              ? this.s.from() +
                ' → ' +
                this.s.to() +
                t(' · Flujo ', ' · Flow ') +
                m(flow)
              : t('Revisá las fechas', 'Check dates')) +
            t(' · Posición pendiente hoy ', ' · Outstanding today ') +
            m(due('sale') - due('purchase')),
          path: '/home',
        },
        q(
          '¿Por qué no hay barras?',
          'Why is my chart empty?',
          'Una venta genera saldo, pero solo el cobro genera un ingreso. Revisá fechas y series visibles.',
          'Sales create balances. Only receipts generate income. Check dates and visible series.',
          '/home',
        ),
        q(
          '¿Total o saldo?',
          'Total or balance?',
          'El total incluye impuestos. El saldo descuenta pagos o cobros vigentes.',
          'Total includes tax. Balance deducts active payments and receipts.',
        ),
      ],
      [
        q(
          '¿Por qué Angular?',
          'Why Angular?',
          'Los componentes independientes separan pantallas, las rutas cargan módulos a demanda y los formularios tipados guían la carga. Sass organiza los temas.',
          'Standalone components, lazy routes and typed forms organize the app. Sass handles themes.',
        ),
        q(
          '¿Signals y RxJS?',
          'Signals and RxJS?',
          'Signals deriva saldos y tablas. RxJS combina el temporizador y el foco de ventana para actualizar vencimientos.',
          'Signals derive balances and tables. RxJS combines timers and focus events for due dates.',
        ),
        q(
          '¿API y almacenamiento?',
          'API and storage?',
          'MSW simula la API en el navegador. Dexie guarda los datos en IndexedDB. Borrar datos del sitio elimina los registros.',
          'MSW simulates the API locally. Dexie stores data in IndexedDB. Clearing site data removes records.',
        ),
        q(
          '¿Gráficos y Excel?',
          'Charts and Excel?',
          'Apache ECharts dibuja las series en SVG. ExcelJS arma el libro en un worker para mantener la pantalla disponible.',
          'Apache ECharts renders SVG charts. ExcelJS builds workbooks in a worker.',
        ),
        q(
          '¿Cómo se evitan duplicados?',
          'Duplicate invoices?',
          'El dominio compara emisor, punto de venta y número, incluso en borradores. En ventas cambia el cliente pero no el emisor.',
          'Issuer, branch and number form a unique key across drafts and confirmed invoices.',
        ),
        q(
          '¿Precisión y pruebas?',
          'Accuracy and tests?',
          'Los importes usan centavos enteros. Vitest prueba las reglas y Playwright verifica recorridos en el navegador.',
          'Amounts use integer cents. Vitest tests rules and Playwright exercises browser flows.',
        ),
        q(
          '¿Usás IA?',
          'Do you use AI?',
          'Uso respuestas prearmadas y cálculos locales. No envío consultas ni registro operaciones.',
          'I use preset answers and local calculations. I send no questions and make no transactions.',
        ),
      ],
    ];
  });
}
