import { test, expect } from '@playwright/test';
import { Workbook } from 'exceljs';
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => console.error(err.message));
  await page.goto('./');
  await expect(page.locator('h1')).toHaveText('Resumen financiero');
});
test('payment survives reload, can be reversed and never changes demo space', async ({
  page: p,
}) => {
  await p.locator('button.line').first().click();
  await p.locator('[name=amount]').fill('100,25');
  await p.getByText('Registrar cobro').click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('.metrics')).toContainText('609.899,75');
  await p.reload();
  await expect(p.locator('.metrics')).toContainText('609.899,75');
  await p.locator('button.line').first().click();
  await p.getByText('Anular', { exact: true }).last().click();
  await p.getByLabel('Motivo').fill('Corrección');
  await p.getByText('Confirmar anulación').click();
  await expect(p.locator('.metrics')).toContainText('610.000,00');
});
test('new invoice and selection across pages export', async ({ page: p }) => {
  await p.getByText('Nueva factura').click();
  await p.locator('[formcontrolname=number]').fill('55');
  await p.locator('[formcontrolname=net]').fill('1000');
  await p.getByText('Revisar', { exact: true }).click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('.metrics')).toContainText('611.210,00');
  await p.locator('nav').getByText('Facturas').click();
  await p.getByRole('checkbox').nth(1).check();
  await p.getByText('→', { exact: true }).click();
  await expect(p.getByText('←', { exact: true })).toBeEnabled();
  await p.getByRole('checkbox').nth(1).check();
  await p.getByText('Excel ↓').click();
  const file = p.waitForEvent('download', { timeout: 10000 });
  await p.getByText(/Seleccionados/).click();
  const book = new Workbook();
  await book.xlsx.readFile(await (await file).path());
  expect(book.getWorksheet('Facturas')?.rowCount).toBe(3);
});
test('mobile, keyboard and translated dark theme', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 760 });
  await p.getByLabel('Tema', { exact: true }).click();
  await p.getByText('Oscuro').click();
  await p.getByLabel('ES / EN').click();
  await p.getByText('Need help?').click();
  await expect(p.locator('dialog')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('dialog')).toHaveCount(0);
  for (const path of [
    'Overview',
    'Invoices',
    'Receivables',
    'Payables',
    'Contacts',
  ]) {
    await p.locator('nav').getByText(path).click();
    await expect(p.locator('h1')).toBeVisible();
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
  }
});
test('purchase batch remains a draft until confirmation', async ({
  page: p,
}) => {
  await p.locator('nav').getByText('Facturas').click();
  await p.getByText('Nuevo lote').click();
  await p.locator('dialog select').first().selectOption('purchase');
  await p.locator('[formcontrolname=number]').fill('678');
  await p.locator('[formcontrolname=net]').fill('100,00');
  await p.getByText('Agregar', { exact: true }).click();
  await p.getByText('Revisar lote').click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('dialog')).toHaveCount(0);
  await p.locator('nav').getByText('Resumen').click();
  await expect(p.locator('.metrics')).toContainText('220.421,00');
});
test('CSV preview and three Excel scopes preserve the exact account sets', async ({
  page: p,
}) => {
  await p.locator('nav').getByText('Facturas').click();
  await p.getByText('Nuevo lote').click();
  await p.getByText('Importar CSV').click();
  const rows = Array.from({ length: 110 }, (_, i) =>
    [
      'venta',
      i < 32 ? 'C002' : 'C001',
      '1',
      5000 + i,
      '2020-01-01',
      '2020-02-01',
      '100,00',
      '21',
    ].join(';'),
  );
  const header =
    'operacion;contacto;punto;numero;emision;vencimiento;neto;tasa';
  await p
    .locator('input[type=file]')
    .setInputFiles({
      name: 'batch.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from([header, ...rows].join(String.fromCharCode(10))),
    });
  await p.getByText('Importar al borrador').click();
  await p.getByText('Revisar lote').click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('dialog')).toHaveCount(0);
  await p.locator('nav').getByText('Por cobrar').click();
  await expect(p.locator('h1')).toHaveText('Por cobrar');
  await p.getByRole('searchbox').fill('C002');
  await expect(p.getByText(/Seleccionar todo/)).toContainText('32');
  for (const i of [1, 2, 3, 4]) await p.getByRole('checkbox').nth(i).check();
  await p.getByText('→', { exact: true }).click();
  await expect(p.locator('.item').nth(1)).toContainText('00005008');
  await p.getByRole('checkbox').nth(1).check();
  for (const [label, n] of [
    ['Seleccionados', 5],
    ['Todos los resultados', 32],
    ['Todos los registros', 120],
  ] as const) {
    await p.getByText('Excel ↓').click();
    const result = p.waitForEvent('download');
    await p.getByText(new RegExp(label)).click();
    const book = new Workbook();
    await book.xlsx.readFile(await (await result).path());
    const sheet = book.getWorksheet('Facturas')!;
    expect(sheet.rowCount).toBe(n + 1);
    expect(sheet.getCell('C2').value).toBe('00001-00005000');
    expect(sheet.getCell('J2').value).toBe(121);
    if (n === 5) expect(sheet.getCell('C6').value).toBe('00001-00005008');
  }
});
