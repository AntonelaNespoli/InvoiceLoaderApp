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
  cents,
  validate,
  shift,
} from '../domain/ledger';
import type { WindowState } from '../shared/windows';
import { parseCsv, header } from './import';
@Component({
  selector: 'fin-editor',
  imports: [FormsModule, ReactiveFormsModule],
  templateUrl: 'editor.html',
})
export class Editor {
  private changes = inject(ChangeDetectorRef);
  state = input.required<Extract<WindowState, { type: 'edit' }>>();
  done = output();
  s = inject(Session);
  t = this.s.t;
  money = this.s.money;
  total = total;
  tax = tax;
  form = inject(FormBuilder).nonNullable.group({
    contact: '',
    point: '1',
    number: '',
    net: '',
    rate: 2100,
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
        },
      })
    ) {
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
    this.form.controls.contact.setValue(this.people()[0]?.id || '');
  }
  net() {
    return cents(this.form.controls.net.value, this.s.lang() === 'en');
  }
  preview() {
    const net = this.net();
    return net + tax({ net, rate: this.form.controls.rate.value });
  }
  edit(l: Line) {
    this.editId = l.id;
    this.form.patchValue({
      ...l,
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
      if (confirmed) this.done.emit();
    }
    return ok;
  }
  async read(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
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
      this.changes.markForCheck();
    }
  }
  template() {
    const a = document.createElement('a');
    a.download = 'finora.csv';
    a.href = URL.createObjectURL(
      new Blob(
        [
          header,
          String.fromCharCode(10),
          [
            this.batch.kind === 'sale' ? 'venta' : 'compra',
            this.people()[0]?.id || 'C001',
            '1',
            '123',
            this.s.day(),
            this.s.day(),
            '100,50',
            '21',
          ].join(';'),
        ],
        { type: 'text/csv' },
      ),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async discard() {
    if (await this.s.save({ op: 'discard', id: this.batch.id }))
      this.done.emit();
  }
}
