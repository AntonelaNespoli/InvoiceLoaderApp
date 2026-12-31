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

  const file = p.waitForEvent('download', { timeout: 10000 });
  await p.getByText(/Exportar selección/).click();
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
  await expect(p.locator('dialog:open')).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.locator('dialog:open')).toHaveCount(0);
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
  await p.getByText('Agregar factura', { exact: true }).click();
  await p.getByText('Revisar lote').click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('dialog:open')).toHaveCount(0);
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
  await p.locator('input[type=file]').setInputFiles({
    name: 'batch.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([header, ...rows].join(String.fromCharCode(10))),
  });
  await p.getByText('Agregar facturas al lote').click();
  await p.getByText('Revisar lote').click();
  await p.getByText('Confirmar', { exact: true }).click();
  await expect(p.locator('dialog:open')).toHaveCount(0);
  await p.locator('nav').getByText('Por cobrar').click();
  await expect(p.locator('h1')).toHaveText('Por cobrar');
  await p.getByRole('searchbox').fill('C002');
  await expect(p.getByText(/Seleccionar todo/)).toContainText('32');
  for (const i of [1, 2, 3, 4]) await p.getByRole('checkbox').nth(i).check();
  await p.getByText('→', { exact: true }).click();
  await expect(p.locator('.item').first()).toContainText('00005008');
  await p.getByRole('checkbox').nth(1).check();
  for (const [label, n] of [
    ['Exportar selección', 5],
    ['Exportar resultados', 32],
    ['Exportar todo', 120],
  ] as const) {
    if (n === 120)
      await p.getByText('Limpiar filtros', { exact: true }).click();
    const result = p.waitForEvent('download');
    await p.getByText(new RegExp(label)).click();
    const book = new Workbook();
    await book.xlsx.readFile(await (await result).path());
    const sheet = book.getWorksheet('Facturas')!;
    expect(sheet.rowCount).toBe(n + 1);
    expect(sheet.getCell('C2').value).toBe('00001-00005000');
    expect(sheet.getCell('G2').value).toBe(121);
    if (n === 5) expect(sheet.getCell('C6').value).toBe('00001-00005008');
  }
});
test('Tique keeps the current step visible on a phone', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 740 });
  await p.locator('nav').getByText('Ayuda').click();
  const guide = p.locator('fin-guide'),
    questions = guide.locator('section button:first-child');
  await questions.first().click();
  await questions.nth(1).click();
  await expect(guide.locator('.questions .talk')).toHaveCount(1);
  await guide.getByText('Mostrame cómo funciona').click();
  for (let i = 0; i < 6; i++) {
    const tour = p.locator('.tour');
    await expect(tour).toContainText(i + 1 + ' / 6');
    await expect(p.locator('.spotlight')).toBeInViewport();
    const r = (await p.locator('.spotlight').boundingBox())!;
    expect(r.y + r.height).toBeLessThanOrEqual((await tour.boundingBox())!.y);
    await tour.locator('.primary').click();
  }
  await expect(p.locator('.tour')).toHaveCount(0);
});
test('returning to movements preserves the expanded day', async ({
  page: p,
}) => {
  await p.getByText(/Ver movimientos/).click();
  const day = p
    .locator('fin-activity details')
    .filter({ has: p.locator('.entry:nth-of-type(2)') })
    .first();
  await day.locator('summary').click();
  await day.getByText('Ver factura').first().click();
  await p.getByText(/Volver a movimientos/).click();
  await expect(day.locator('.entry').first()).toBeVisible();
});
test('CSV examples support retry and preserve a draft on discard', async ({
  page: p,
}) => {
  await p.locator('nav').getByText('Facturas').click();
  await p.getByText('Nuevo lote').click();
  await p.getByText('Importar CSV').click();
  await p.getByText('Probar error').click();
  await expect(p.locator('dialog p.error').first()).toContainText('neto');
  await expect(p.getByText('Agregar facturas al lote')).toBeDisabled();
  await p.getByText('Ejemplo válido').click();
  await p.getByText('Agregar facturas al lote').click();
  await expect(p.getByText('Revisar lote')).toBeEnabled();
  await p.getByText('Importar CSV').click();
  await p.getByText('Probar error').click();
  await p.getByText('Descartar archivo').click();
  await expect(p.getByText('Revisar lote')).toBeEnabled();
});
test('contact receivables reconcile with the open and partial status filters', async ({
  page: p,
}) => {
  await p.locator('nav').getByText('Contactos').click();
  const btn = p
    .locator('.cards button:enabled')
    .filter({ hasText: 'Por cobrar' })
    .first();
  const balance = (await btn.locator('b').innerText()).replace('→', '').trim();
  await btn.click();
  await expect(p.locator('.paper .sale b')).toHaveText(balance);
  await p.locator('.states button').click();
  await expect(p.locator('.choices input:checked')).toHaveCount(2);
  await p.keyboard.press('Escape');
  await expect(p.locator('.choices')).toHaveCount(0);
});
test('rolling dates and calendar month use a single active preset', async ({
  page: p,
}) => {
  await p.clock.setFixedTime(new Date('2026-06-30T15:00:00Z'));
  await p.reload();
  const dates = p.locator('input[type=date]:visible');
  for (const label of ['Este mes', '30 días', '7 días']) {
    const button = p.getByRole('button', { name: label, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('button[aria-pressed=true].on')).toHaveCount(1);
    await expect(dates.first()).toHaveValue(
      label === '7 días' ? '2026-06-24' : '2026-06-01',
    );
  }
  await dates.first().fill('2026-06-02');
  await expect(p.locator('button[aria-pressed=true].on')).toHaveCount(0);
});
