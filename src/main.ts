import {Tour} from './features/tour';
import { preference } from './shared/preferences';
import { Component, inject, effect, Injectable } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideRouter,
  Router,
  RouterOutlet,
  withHashLocation,
} from '@angular/router';
import {
  provideTransloco,
  TranslocoService,
  TranslocoPipe,
} from '@jsverse/transloco';
import { of } from 'rxjs';
import { Session } from './shared/session';
import { Windows } from './shared/windows';
import { Popup } from './features/popup';

@Injectable()
class Catalog {
  getTranslation(lang: string) {
    const labels =
      lang === 'es'
        ? [
            'Resumen',
            'Facturas',
            'Por cobrar',
            'Por pagar',
            'Contactos',
            'Ayuda',
          ]
        : [
            'Overview',
            'Invoices',
            'Receivables',
            'Payables',
            'Contacts',
            'Help',
          ];
    return of(Object.fromEntries(paths.map((p, i) => [p, labels[i]])));
  }
}
const paths = ['home', 'invoices', 'in', 'out', 'contacts', 'help'];
@Component({
  selector: 'finora-app',
  imports: [RouterOutlet, TranslocoPipe, Tour, Popup],
  templateUrl: 'app.html',
})
class App {
  s = inject(Session);
  w = inject(Windows);
  router = inject(Router);
  i18n = inject(TranslocoService);
  paths = paths;
  t = this.s.t;
  constructor() {
    effect(() => {
      document.documentElement.lang = this.s.lang();
      this.i18n.setActiveLang(this.s.lang());
      preference('lang', this.s.lang());
      preference('theme', this.s.theme());
    });
    void this.s.init();
  }
  navigate(p: string) {
    if (p === 'help') this.w.open({ type: 'help' });
    else void this.router.navigateByUrl('/' + p);
  }
  reload() {
    location.reload();
  }
}
bootstrapApplication(App, {
  providers: [
    provideTransloco({
      config: {
        availableLangs: ['es', 'en'],
        defaultLang: 'es',
        reRenderOnLangChange: true,
      },
      loader: Catalog,
    }),
    provideRouter(
      [
        {
          path: 'home',
          loadComponent: () =>
            import('./features/dashboard').then((m) => m.Dashboard),
        },
        ...paths.slice(1, 5).map((path) => ({
          path,
          loadComponent: () =>
            import('./features/records').then((m) => m.Records),
        })),
        { path: '**', redirectTo: 'home' },
      ],
      withHashLocation(),
    ),
  ],
});
