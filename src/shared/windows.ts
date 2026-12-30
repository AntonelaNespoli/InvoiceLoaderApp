import { Injectable, signal } from '@angular/core';
import type { Batch, Contact, Account, Kind } from '../domain/ledger';
export type WindowState =
  | { type: 'contact'; contact?: Contact }
  | { type: 'edit'; kind: Kind; batch?: Batch; single?: boolean }
  | { type: 'detail'; row: Account }
  | { type: 'help' | 'reset' | 'space' | 'theme' };
@Injectable({ providedIn: 'root' })
export class Windows {
  current = signal<WindowState | null>(null);
  open = (state: WindowState) => this.current.set(state);
}
