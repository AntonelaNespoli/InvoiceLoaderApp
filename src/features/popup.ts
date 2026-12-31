import { preference } from '../shared/preferences';
import { Component, ElementRef, viewChild, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Session } from '../shared/session';
import { Windows, type WindowState } from '../shared/windows';
import {
  charge,
  cents,
  uid,
  total,
  type Contact,
  type Command,
} from '../domain/ledger';
import { Editor } from './editor';
@Component({
  selector: 'fin-popup',
  imports: [FormsModule, Editor],
  templateUrl: 'popup.html',
})
export class Popup {
  state = input.required<WindowState>();
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  s = inject(Session);
  w = inject(Windows);
  t = this.s.t;
  money = this.s.money;
  total = total;
  who: Contact = {
    id: 'C' + uid().slice(0, 5).toUpperCase(),
    name: '',
    role: 'both',
    archived: false,
  };
  charge = charge;
  confirmation = '';
  currentRow(id: string) {
    return this.s.rows().find((a) => a.id === id)!;
  }
  amount = '';
  date = this.s.day();
  ref = '';
  question = -1;
  review = false;
  reason = '';
  voidId = '';
  questions = () =>
    this.t(
      [
        '¿Qué vence hoy?',
        '¿Cómo cargo un lote?',
        '¿Cómo se hizo Finora?',
        '¿Dónde quedan mis datos?',
      ],
      [
        'What’s due today?',
        'How do I add a batch?',
        'How was Finora built?',
        'Where is my data?',
      ],
    );
  answers() {
    const due = this.s
      .rows()
      .filter((a) => a.due === this.s.day() && a.balance);
    return [
      (['sale', 'purchase'] as const)
        .map(
          (k) =>
            this.s.kind(k) +
            ' · ' +
            this.money(
              due
                .filter((a) => a.kind === k)
                .reduce((n, a) => n + a.balance, 0),
            ),
        )
        .join(' / '),
      this.t(
        'Entrá a Facturas → Nuevo lote. Agregá compras o ventas, revisá los importes y confirmá. Hasta entonces no afectan los saldos.',
        'Open Invoices → New batch. Add purchases or sales, review and confirm to update balances.',
      ),
      this.t(
        'Finora moderniza InvoiceLoaderApp con Angular, Sass y Apache ECharts. MSW simula la API en este navegador. Mi guía usa respuestas prearmadas.',
        'Finora brings InvoiceLoaderApp to Angular, Sass and Apache ECharts. MSW simulates the API locally. My answers are scripted.',
      ),
      this.t(
        'En IndexedDB, solo en este navegador. Usá datos ficticios. Restablecer la demo conserva tu espacio personal.',
        'In IndexedDB on this browser. Use fictional data. Resetting the demo preserves your personal space.',
      ),
    ];
  }
  ngOnInit() {
    const st = this.state();
    if (st.type === 'contact' && st.contact) this.who = { ...st.contact };
    if (st.type === 'detail')
      this.amount = (st.row.balance / 100)
        .toFixed(2)
        .replace('.', this.t(',', '.'));
  }
  ngAfterViewInit() {
    this.dialog().nativeElement.showModal();
  }
  editor = viewChild(Editor);
  requestClose() {
    if (
      this.editor()?.dirty &&
      !window.confirm(
        this.t(
          '¿Descartar los cambios sin guardar? Las filas guardadas se conservan.',
          'Discard unsaved changes? Saved rows will be kept.',
        ),
      )
    )
      return;
    this.close();
  }
  close() {
    if (this.s.busy()) return;
    this.dialog().nativeElement.close();
    this.s.error.set('');
    this.w.current.set(null);
  }
  async submit(action: Command | { op: 'reset' }) {
    if (!(await this.s.save(action))) return;
    const st = this.state();
    if (st.type === 'detail') {
      this.confirmation =
        action.op === 'move'
          ? this.t(
              st.row.kind === 'sale' ? 'Cobro registrado' : 'Pago registrado',
              'Payment recorded',
            ) +
            ' · ' +
            this.money(action.move.amount)
          : this.t('Movimiento anulado', 'Movement reversed');
      this.voidId = this.ref = this.reason = '';
      this.review = false;
      this.amount = (this.currentRow(st.row.id).balance / 100)
        .toFixed(2)
        .replace('.', this.t(',', '.'));
      this.dialog().nativeElement.querySelector('.content')?.scrollTo(0, 0);
    } else {
      if (action.op === 'contact')
        this.w.notify(this.t('Contacto guardado', 'Contact saved'));
      this.close();
    }
  }
  number() {
    return cents(this.amount, this.s.lang() === 'en');
  }
  pay() {
    const st = this.state();
    if (st.type !== 'detail') return;
    if (!this.number() || this.number() > this.currentRow(st.row.id).balance)
      return this.s.error.set('amount');
    if (!this.review) {
      this.review = true;
      this.s.error.set('');
      return;
    }
    void this.submit({
      op: 'move',
      move: {
        line: st.row.id,
        amount: this.number(),
        date: this.date,
        reference: this.ref,
        id: uid(),
      },
    });
  }
  switchSpace() {
    const target = this.s.space() === 'demo' ? 'personal' : 'demo';
    if (preference('space', target) !== target) {
      this.s.error.set('storage');
      return;
    }
    location.reload();
  }
  contact(edit: boolean) {
    this.who.incomplete = false;
    this.who.id = this.who.id.trim().toUpperCase();
    this.who.name = this.who.name.trim();
    void this.submit({ op: 'contact', contact: this.who, edit });
  }
}
