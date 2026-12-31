import { Injectable, signal } from '@angular/core';
import type { Batch, Contact, Account, Kind } from '../domain/ledger';
export type WindowState =
  | { type: 'contact'; contact?: Contact }
  | { type: 'edit'; kind: Kind; batch?: Batch; single?: boolean }
  | { type: 'detail'; row: Account; fromSummary?: boolean }
  | { type: 'help' | 'reset' | 'space' | 'theme' };
@Injectable({ providedIn: 'root' })
export class Windows {
  read = new Set<string>();
  tour = signal(-1);
  notice = signal<{ text: string; batch?: string } | null>(null);
  timer?: number;
  pause() {
    window.clearTimeout(this.timer);
  }
  resume() {
    this.pause();
    this.timer = window.setTimeout(() => this.notice.set(null), 5000);
  }
  notify(text: string, batch?: string) {
    this.notice.set({ text, batch });
    this.resume();
  }
  current = signal<WindowState | null>(null);
  open = (state: WindowState) => this.current.set(state);
}
