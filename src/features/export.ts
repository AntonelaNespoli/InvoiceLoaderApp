import { inject, Injectable, signal } from '@angular/core';
import { Session } from '../shared/session';
import { request } from '../api/local';
export interface Sheet {
  name: string;
  headers: string[];
  rows: (string | number)[][];
  amounts: number[];
  dates?: number[];
}
@Injectable()
export class Exporter {
  private s = inject(Session);
  busy = signal(false);
  worker?: Worker;
  private disposed = false;
  async download(sheets: Sheet[]) {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const revision = this.s.db().revision;
      if (
        (await request(this.s.space())).revision !== revision ||
        this.s.db().revision !== revision
      ) {
        this.s.error.set('conflict');
        return;
      }
      if (this.disposed) return;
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
        a.download = 'finora-' + sheets[0].name + '-' + this.s.day() + '.xlsx';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        this.stop();
      };
      worker.postMessage(sheets);
    } catch {
      this.fail();
    } finally {
      if (!this.worker) this.busy.set(false);
    }
  }
  fail() {
    this.stop();
    this.s.error.set('export');
  }
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
    this.busy.set(false);
  }
  ngOnDestroy() {
    this.disposed = true;
    this.stop();
  }
}
