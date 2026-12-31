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
5. Abrí **Ayuda → Mostrame cómo funciona**. Tique señala los controles en seis pasos. Podés salir con Escape. Las respuestas se calculan localmente y el recorrido no registra operaciones.

## Cómo leer los saldos

Por cobrar y Por pagar incluyen comprobantes pendientes y parciales. Desde Contactos, elegí un saldo para ver las facturas que lo componen. En el resumen, el flujo neto muestra los ingresos menos los egresos registrados durante el período. Abrí **Ver movimientos** para consultar un día y volver desde la factura.

## Importar y exportar

En **Facturas → Nuevo lote**, elegí la operación y abrí **Importar CSV**. Descargá la plantilla o probá los ejemplos. Usá un contacto activo compatible, fechas AAAA-MM-DD y coma decimal.

```csv
codigo;punto;numero;emision;vencimiento;neto;impuestos
C001;1;321;2025-02-01;2025-03-01;100,00;IVA21|IIBB3
```

Cada fila hereda la operación del lote. Si incluís la columna opcional `operacion`, usá `venta` o `compra` según corresponda. Elegí un IVA entre `IVA0`, `IVA105`, `IVA21` e `IVA27`. Podés sumar `IIBB3` y `MUN1` con el separador `|`. Las tasas son ilustrativas y se aplican sobre el neto. El ejemplo suma ARS 124,00.

Corregí las filas señaladas antes de agregar el archivo al borrador. Revisá y confirmá el lote para que impacte en las cuentas.

Excel conserva las columnas y el orden de la tabla. Exportá las filas marcadas o todos los resultados del filtro. Para exportar el listado completo, limpiá los filtros primero.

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
