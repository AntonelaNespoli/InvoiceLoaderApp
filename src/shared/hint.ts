import { Component, input, signal, ElementRef, inject } from '@angular/core';
@Component({
  selector: 'fin-hint',
  template: `<button
      type="button"
      class="hint"
      [attr.aria-label]="text()"
      (click)="show()"
      (mouseenter)="show()"
      (focus)="show()"
      (mouseleave)="hide()"
      (blur)="hide()"
      (keydown.escape)="hide(); $event.preventDefault()"
    ></button>
    @if (open()) {
      <span role="tooltip" [style.top.px]="y" [style.left.px]="x">{{
        text()
      }}</span>
    }`,
  host: { '(window:resize)': 'hide()' },
})
export class Hint {
  text = input.required<string>();
  open = signal(false);
  host = inject(ElementRef);
  x = 0;
  y = 0;
  show() {
    const r = this.host.nativeElement.getBoundingClientRect();
    this.x = Math.max(6, Math.min(innerWidth - 272, r.left));
    this.y = r.bottom > innerHeight - 130 ? r.top - 108 : r.bottom + 6;
    this.open.set(true);
  }
  hide() {
    this.open.set(false);
  }
}
