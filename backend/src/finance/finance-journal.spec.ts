import { AccountingSettings, DEFAULT_ACCOUNTING_SETTINGS, JournalEntryInput, buildJournal } from './finance-journal';

const settings: AccountingSettings = {
  ...DEFAULT_ACCOUNTING_SETTINGS,
  counterpartDefault: '111005',
  counterpartByProvider: { mercadopago: '11200501' },
  vatGenerated: '240801',
  vatDeductible: '240802',
  withholdingPayable: '236540',
  withholdingReceivable: '135515',
};
const cats = new Map([
  ['inc', { name: 'Suscripciones', accountCode: '417005' }],
  ['exp', { name: 'Herramientas', accountCode: '513595' }],
  ['none', { name: 'Sin cuenta', accountCode: null }],
]);
const entry = (over: Partial<JournalEntryInput>): JournalEntryInput => ({
  id: 'e',
  entryNumber: 'MOV-2026-000001',
  kind: 'income',
  categoryId: 'inc',
  accrualDate: '2026-03-10',
  currency: 'COP',
  fxRate: 1,
  amountBaseMinor: 11900000,
  taxAmountMinor: null,
  withholdingMinor: null,
  source: 'manual',
  externalProvider: null,
  reversesEntryId: null,
  description: 'Venta',
  vendor: null,
  tenantName: 'Go Solar',
  ...over,
});
const view = (lines: ReturnType<typeof buildJournal>['lines']) => lines.map((l) => [l.account, l.debitMinor, l.creditMinor]);

describe('buildJournal', () => {
  it('ingreso con IVA y retención: banco, anticipo, ingreso e IVA', () => {
    const j = buildJournal([entry({ taxAmountMinor: 1900000, withholdingMinor: 400000 })], cats, settings);
    expect(view(j.lines)).toEqual([
      ['111005', 11500000, 0],
      ['135515', 400000, 0],
      ['417005', 0, 10000000],
      ['240801', 0, 1900000],
    ]);
    expect(j).toMatchObject({ balanced: true, totalDebit: 11900000, issues: [] });
    expect(j.lines[0]).toMatchObject({ voucherType: 'CC', voucherNumber: 'MOV-2026-000001', thirdPartyName: 'Go Solar', date: '2026-03-10' });
  });

  it('gasto en USD: separa IVA descontable y retención por pagar convertidos a COP', () => {
    const j = buildJournal(
      [entry({ kind: 'expense', categoryId: 'exp', currency: 'USD', fxRate: 4000, amountBaseMinor: 4000000, taxAmountMinor: 100, withholdingMinor: 50, vendor: { name: 'Figma', taxIdType: 'TAX_ID', taxId: '77-1' } })],
      cats,
      settings,
    );
    // 10 USD = 40.000 COP; IVA 1 USD = 4.000; retención 0,50 USD = 2.000.
    expect(view(j.lines)).toEqual([
      ['513595', 3600000, 0],
      ['240802', 400000, 0],
      ['111005', 0, 3800000],
      ['236540', 0, 200000],
    ]);
    expect(j.lines[0]).toMatchObject({ thirdPartyId: '77-1', thirdPartyName: 'Figma' });
    expect(j.balanced).toBe(true);
  });

  it('pagos de pasarela usan su cuenta y no separan la retención (ya es otro movimiento)', () => {
    const j = buildJournal([entry({ source: 'payment_provider', externalProvider: 'mercadopago', withholdingMinor: 30000 })], cats, settings);
    expect(view(j.lines)).toEqual([
      ['11200501', 11900000, 0],
      ['417005', 0, 11900000],
    ]);
  });

  it('un reverso invierte débitos y créditos', () => {
    const j = buildJournal([entry({ reversesEntryId: 'orig' })], cats, settings);
    expect(view(j.lines)).toEqual([
      ['111005', 0, 11900000],
      ['417005', 11900000, 0],
    ]);
  });

  it('informa categorías sin cuenta, contrapartida faltante y separaciones imposibles', () => {
    const j = buildJournal(
      [entry({ categoryId: 'none' }), entry({ kind: 'expense', categoryId: 'exp', taxAmountMinor: 1000 })],
      cats,
      { ...DEFAULT_ACCOUNTING_SETTINGS },
    );
    expect(j.issues).toEqual([
      { level: 'error', message: 'La categoría "Sin cuenta" no tiene cuenta contable', count: 1 },
      { level: 'error', message: 'Falta la cuenta de contrapartida (banco o pasarela)', count: 2 },
      { level: 'warning', message: 'Sin cuenta de IVA descontable: el valor queda dentro del ingreso o gasto', count: 1 },
      { level: 'warning', message: 'Gastos sin documento del proveedor (NIT o cédula)', count: 1 },
    ]);
    expect(j.balanced).toBe(true);
  });

  it('la huella cambia si cambia el contenido contable', () => {
    const a = buildJournal([entry({})], cats, settings).fingerprint;
    expect(buildJournal([entry({ description: 'otra' })], cats, settings).fingerprint).toBe(a);
    expect(buildJournal([entry({ amountBaseMinor: 1 })], cats, settings).fingerprint).not.toBe(a);
  });
});
