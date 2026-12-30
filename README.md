# Finora

Aplicación de demostración para gestionar facturas de compra y venta, cuentas por cobrar y cuentas por pagar. Finora usa Angular 22 y se ejecuta desde la raíz del repositorio.

## Ejecución local

Usá Node.js 24.22.3 y npm. Desde la raíz del repositorio ejecutá

```sh
npm ci
npm start
```

Abrí [Finora en localhost](http://localhost:4200). El navegador necesita IndexedDB y service workers. Usá localhost o HTTPS. La aplicación funciona sin credenciales.

## Recorrido sugerido

1. Explorá el panel de demostración y compará los gráficos de ECharts con los saldos de las cuentas.
2. Cargá una venta y registrá un cobro parcial. Recargá la página y comprobá el saldo pendiente.
3. Importá un lote de compras desde CSV. Revisá los errores antes de confirmar.
4. Seleccioná facturas en distintas páginas. Excel permite descargar la selección, los resultados filtrados o el listado completo.
5. Probá el tema oscuro, el cambio de idioma y las preguntas de Tique.

## Datos y límites

La API simulada con MSW usa Dexie e IndexedDB. Los espacios de demostración y personal se guardan por separado en el navegador. Usá datos ficticios. No hay autenticación, sincronización entre equipos ni copias de seguridad. Borrar los datos del sitio elimina los registros locales. El Excel es un informe y no restaura el espacio.

Los importes se calculan en centavos. La validación de facturas y movimientos se concentra en el dominio. El módulo de exportación genera los libros con ExcelJS en un worker. Los estilos usan Sass.

## Verificación

Desde la raíz del repositorio y con el puerto 4291 disponible ejecutá

```sh
npm test
npx playwright install chromium
npm run e2e
npm run build
```

El build genera los archivos estáticos en `dist/finora/browser/`. Para servirlos bajo la ruta del repositorio en GitHub Pages, usá `npm run build -- --base-href /InvoiceLoaderApp/`. Ambos comandos solo compilan la aplicación.
