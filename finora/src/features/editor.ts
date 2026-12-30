import { Component, input, output } from '@angular/core';
@Component({ selector: 'fin-editor', template: '' })
export class Editor {
  state = input<unknown>();
  done = output();
}
