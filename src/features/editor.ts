import {
  Component,
  ChangeDetectorRef,
  input,
  output,
  inject,
} from '@angular/core';
import { FormsModule, ReactiveFormsModule, FormBuilder } from '@angular/forms';
import { Session } from '../shared/session';
import {
  type Batch,
  type Line,
  uid,
  total,
  tax,
  charge,
  key,
  levies,
  vatRates,
  type Levy,
  cents,
  validate,
  shift,
} from '../domain/ledger';
import { Hint } from '../shared/hint';
import { Windows, type WindowState } from '../shared/windows';
import { parseCsv, header } from './import';
@Component({
  selector: 'fin-editor',
  imports: [Hint, FormsModule, ReactiveFormsModule],
  templateUrl: 'editor.html',
})
export class Editor {
  private changes = inject(ChangeDetectorRef);
  state = input.required<Extract<WindowState, { type: 'edit' }>>();
  done = output();
  s = inject(Session);
  t = this.s.t;
  money = this.s.money;
  w = inject(Windows);
  importing = false;
  reading = false;
  quickId = '';
  completing = false;
  phone = '';
  email = '';
  charge = charge;
  levies = levies;
  rates = Object.values(vatRates);
  fields: Record<string, string> = {};
  modeName() {
    return this.batch.kind === 'sale'
      ? this.t('Total a cobrar', 'To collect')
      : this.t('Total a pagar', 'To pay');
  }
  name(e: Levy) {
    return (
      (e.code === 'IIBB3' ? 'IIBB' : this.t('Municipal', 'Local')) +
      ' ' +
      e.rate / 100 +
      '%'
    );
  }
  digits(input: HTMLInputElement, field: 'point' | 'number') {
    input.value = input.value.replace(/[^0-9]/g, '');
    this.form.controls[field].setValue(input.value);
  }
  checked(e: Levy) {
    return this.form.controls.extras.value.some((x) => x.code === e.code);
  }
  toggle(e: Levy) {
    const c = this.form.controls.extras;
    c.setValue(
      this.checked(e)
        ? c.value.filter((x) => x.code !== e.code)
        : [...c.value, e],
    );
    c.markAsDirty();
  }
  async complete() {
    const c = this.s.db().contacts.find((c) => c.id === this.quickId);
    if (
      c &&
      (await this.s.save({
        op: 'contact',
        contact: {
          ...c,
          phone: this.phone,
          email: this.email,
          incomplete: false,
        },
        edit: true,
      }))
    ) {
      this.quickId = '';
      this.completing = false;
      this.changes.markForCheck();
    }
  }
  total = total;
  tax = tax;
  form = inject(FormBuilder).nonNullable.group({
    contact: '',
    point: '1',
    number: '',
    net: '',
    rate: 2100,
    extras: [[] as Levy[]],
    issued: this.s.day(),
    due: shift(this.s.day(), 7),
  });
  batch!: Batch;
  editId = '';
  review = false;
  remove = '';
  csv?: ReturnType<typeof parseCsv>;
  contactName = '';
  creating = false;
  get dirty() {
    return this.form.dirty || !!this.csv || !!this.contactName;
  }
  async createContact() {
    const id = 'C' + uid().slice(0, 6).toUpperCase();
    if (
      await this.s.save({
        op: 'contact',
        edit: false,
        contact: {
          id,
          name: this.contactName.trim(),
          role: this.batch.kind,
          archived: false,
          incomplete: true,
        },
      })
    ) {
      this.quickId = id;
      this.phone = this.email = '';
      this.form.controls.contact.setValue(id);
      this.contactName = '';
      this.creating = false;
      this.changes.markForCheck();
    }
  }

  ngOnInit() {
    const st = this.state();
    this.batch = structuredClone(
      st.batch ?? {
        id: uid(),
        kind: st.kind,
        title: this.t('Lote ', 'Batch ') + this.s.day(),
        confirmed: false,
        lines: [],
      },
    );
    this.choose();
  }
  people() {
    return this.s
      .db()
      .contacts.filter(
        (c) => !c.archived && (c.role === 'both' || c.role === this.batch.kind),
      );
  }
  choose() {
    this.fields = {};
    this.s.error.set('');
    const c = this.form.controls.contact;
    if (!this.people().some((x) => x.id === c.value))
      c.setValue(c.value ? '' : this.people()[0]?.id || '');
  }
  net() {
    return cents(this.form.controls.net.value, this.s.lang() === 'en');
  }
  preview() {
    const net = this.net();
    return (
      net +
      tax({
        net,
        extras: this.form.controls.extras.value,
        rate: this.form.controls.rate.value,
      })
    );
  }
  edit(l: Line) {
    this.fields = {};
    this.importing = false;
    this.editId = l.id;
    this.form.patchValue({
      ...l,
      extras: l.extras ?? [],
      net: (l.net / 100).toFixed(2).replace('.', this.t(',', '.')),
    });
  }
  sum(lines: Line[]) {
    return lines.reduce((n, l) => n + total(l), 0);
  }
  totals() {
    const lines = this.batch.lines;
    return [0, 1050, 2100, 2700]
      .map((rate) => {
        const group = lines.filter((l) => l.rate === rate);
        return {
          rate,
          n: group.length,
          net: group.reduce((n, l) => n + l.net, 0),
          total: this.sum(group),
        };
      })
      .filter((g) => g.n);
  }
  async add() {
    const l = {
      ...this.form.getRawValue(),
      id: this.editId || uid(),
      net: this.net(),
    };
    this.fields = {};
    this.s.error.set('');
    if (!this.people().some((x) => x.id === l.contact))
      this.fields['contact'] = this.s.message('contact');
    if (!+l.point)
      this.fields['point'] = this.t(
        'Usá entre 1 y 5 dígitos, mayor que cero.',
        'Use 1–5 digits, greater than zero.',
      );
    if (!+l.number)
      this.fields['number'] = this.t(
        'Usá entre 1 y 8 dígitos, mayor que cero.',
        'Use 1–8 digits, greater than zero.',
      );
    else if (
      [
        ...this.s.db().batches.filter((b) => b.id !== this.batch.id),
        this.batch,
      ].some((b) =>
        b.lines.some(
          (a) => a.id !== l.id && key(b.kind, a) === key(this.batch.kind, l),
        ),
      )
    )
      this.fields['number'] = this.s.message('duplicate');
    if (!l.issued || l.issued > this.s.day())
      this.fields['issued'] = this.t(
        'La emisión no puede ser futura.',
        'Issue date cannot be in the future.',
      );
    if (!l.due || l.due < l.issued)
      this.fields['due'] = this.t(
        'Debe ser igual o posterior a la emisión.',
        'Must be on or after issue date.',
      );
    if (!l.net) this.fields['net'] = this.s.message('amount');
    const first = Object.keys(this.fields)[0];
    if (first) {
      document
        .querySelector<HTMLElement>('[formControlName="' + first + '"]')
        ?.focus();
      return;
    }
    const lines = this.editId
      ? this.batch.lines.map((a) => (a.id === this.editId ? l : a))
      : [...this.batch.lines, l];
    if (this.state().single) {
      const b = {
        ...this.batch,
        title: 'F-' + l.point + '-' + l.number,
        lines: [
          { ...l, name: this.people().find((c) => c.id === l.contact)?.name },
        ],
      };
      try {
        validate(this.s.db(), b, this.s.day());
        this.s.error.set('');
        this.batch = b;
        this.editId = l.id;
        this.review = true;
      } catch (e) {
        this.s.error.set((e as Error).message);
      }
    } else if (await this.save(lines)) {
      this.clear();
    }
  }
  clear() {
    this.form.reset();
    this.choose();
    this.editId = '';
    this.s.error.set('');
  }
  async save(lines: Line[], confirmed = false) {
    const ok = await this.s.save({
      op: 'save',
      batch: { ...this.batch, lines, confirmed },
    });
    if (ok) {
      this.batch = structuredClone(
        this.s.db().batches.find((b) => b.id === this.batch.id)!,
      );
      this.remove = '';
      this.csv = undefined;
      this.importing = false;
      this.changes.markForCheck();
      if (confirmed) {
        this.w.notify(
          '✓ ' +
            lines.length +
            this.t(' factura(s) registradas', ' invoice(s) saved') +
            ' · ' +
            this.s.kind(this.batch.kind) +
            ' · ' +
            this.money(this.sum(lines)),
          this.batch.id,
        );
        this.done.emit();
      }
    }
    return ok;
  }
  async finishDraft() {
    if (await this.save(this.batch.lines)) {
      this.w.notify(
        this.t('Borrador guardado en Facturas', 'Draft saved in Invoices'),
      );
      this.done.emit();
    }
  }
  async read(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    this.reading = true;
    input.value = '';
    this.csv = undefined;
    try {
      if (file.size > 5000000) throw Error();
      this.csv = parseCsv(
        await file.text(),
        this.s.db(),
        this.batch,
        this.s.day(),
      );
      this.s.error.set('');
    } catch {
      this.s.error.set('invalid');
    } finally {
      this.reading = false;
      this.changes.markForCheck();
    }
  }
  sample(invalid = false) {
    const people = this.people(),
      day = this.s.day();
    const rows = [0, 1].map((i) =>
      [
        people[i % people.length]?.id || 'C001',
        '1',
        Math.floor(10000000 + Math.random() * 80000000),
        day,
        day,
        invalid && i === 1 ? '' : '100,50',
        'IVA21|IIBB3',
      ].join(';'),
    );
    return [header, ...rows].join('\n');
  }
  example(invalid: boolean) {
    this.s.error.set('');
    this.csv = parseCsv(
      this.sample(invalid),
      this.s.db(),
      this.batch,
      this.s.day(),
    );
  }
  template() {
    const a = document.createElement('a');
    a.download = 'finora.csv';
    a.href = URL.createObjectURL(
      new Blob([this.sample()], { type: 'text/csv' }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async discard() {
    if (await this.s.save({ op: 'discard', id: this.batch.id }))
      this.done.emit();
  }
}
