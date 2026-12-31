import { createHash } from 'crypto';
import { baseMinorOf } from './finance-money';

/**
 * Traducción del libro de movimientos a un libro diario de partida doble, para importar en el software
 * contable (Siigo, Alegra, World Office). Las cuentas las define el contador:
 *  - cada subcategoría tiene su cuenta (ingreso, gasto o, p. ej., anticipo de impuestos);
 *  - la contrapartida es la cuenta de banco o de la pasarela donde entra o sale el dinero;
 *  - IVA y retenciones se separan si están configuradas sus cuentas.
 */
export interface AccountingSettings {
  /** Tipo de comprobante en el software contable (p. ej. CC). */
  voucherType: string;
  costCenter: string;
  /** Cuenta de banco o caja por defecto. */
  counterpartDefault: string;
  /** Cuenta de la billetera de cada pasarela (p. ej. mercadopago → saldo en Mercado Pago). */
  counterpartByProvider: Record<string, string>;
  /** IVA generado en ventas. */
  vatGenerated: string;
  /** IVA descontable en compras. */
  vatDeductible: string;
  /** Retenciones que la empresa practica a proveedores (por pagar). */
  withholdingPayable: string;
  /** Retenciones que le practican a la empresa sus clientes (anticipo de impuestos). */
  withholdingReceivable: string;
}

export const DEFAULT_ACCOUNTING_SETTINGS: AccountingSettings = {
  voucherType: 'CC',
  costCenter: '',
  counterpartDefault: '',
  counterpartByProvider: {},
  vatGenerated: '',
  vatDeductible: '',
  withholdingPayable: '',
  withholdingReceivable: '',
};

export interface JournalEntryInput {
  id: string;
  entryNumber: string;
  kind: 'income' | 'expense';
  categoryId: string;
  accrualDate: string;
  currency: string;
  fxRate: number;
  amountBaseMinor: number;
  taxAmountMinor: number | null;
  withholdingMinor: number | null;
  source: string;
  externalProvider: string | null;
  reversesEntryId: string | null;
  description: string | null;
  vendor: { name: string; taxIdType: string | null; taxId: string | null } | null;
  tenantName: string | null;
}

export interface JournalLine {
  voucherType: string;
  voucherNumber: string;
  date: string;
  account: string;
  thirdPartyIdType: string;
  thirdPartyId: string;
  thirdPartyName: string;
  description: string;
  costCenter: string;
  debitMinor: number;
  creditMinor: number;
}

export interface JournalIssue {
  level: 'error' | 'warning';
  message: string;
  count: number;
}

const roleLabel = { vatGenerated: 'IVA generado', vatDeductible: 'IVA descontable', withholdingPayable: 'retenciones por pagar', withholdingReceivable: 'retenciones a favor' } as const;

export function buildJournal(entries: JournalEntryInput[], categories: Map<string, { name: string; accountCode: string | null }>, s: AccountingSettings) {
  const lines: JournalLine[] = [];
  const unmapped = new Map<string, number>();
  const missingSplit = new Map<string, number>();
  let noCounterpart = 0;
  let noTaxId = 0;

  for (const e of entries) {
    const cat = categories.get(e.categoryId);
    const account = cat?.accountCode ?? '';
    if (!account) unmapped.set(cat?.name ?? e.categoryId, (unmapped.get(cat?.name ?? e.categoryId) ?? 0) + 1);
    const counterpart = (e.externalProvider && s.counterpartByProvider[e.externalProvider]) || s.counterpartDefault;
    if (!counterpart) noCounterpart++;

    const gross = e.amountBaseMinor;
    const toBase = (minor: number | null) => (minor ? Math.min(gross, baseMinorOf(minor, e.currency, e.fxRate)) : 0);
    let vat = toBase(e.taxAmountMinor);
    // Las retenciones de una pasarela ya son su propio movimiento (categoría de retenciones): no se separan dos veces.
    let withholding = e.source === 'payment_provider' ? 0 : toBase(e.withholdingMinor);
    const vatAccount = e.kind === 'income' ? s.vatGenerated : s.vatDeductible;
    const whAccount = e.kind === 'income' ? s.withholdingReceivable : s.withholdingPayable;
    if (vat && !vatAccount) {
      missingSplit.set(roleLabel[e.kind === 'income' ? 'vatGenerated' : 'vatDeductible'], (missingSplit.get(roleLabel[e.kind === 'income' ? 'vatGenerated' : 'vatDeductible']) ?? 0) + 1);
      vat = 0;
    }
    if (withholding && !whAccount) {
      missingSplit.set(roleLabel[e.kind === 'income' ? 'withholdingReceivable' : 'withholdingPayable'], (missingSplit.get(roleLabel[e.kind === 'income' ? 'withholdingReceivable' : 'withholdingPayable']) ?? 0) + 1);
      withholding = 0;
    }

    const party = e.vendor
      ? { type: e.vendor.taxIdType ?? '', id: e.vendor.taxId ?? '', name: e.vendor.name }
      : { type: '', id: '', name: e.tenantName ?? '' };
    if (e.kind === 'expense' && !party.id) noTaxId++;
    const base = {
      voucherType: s.voucherType,
      voucherNumber: e.entryNumber,
      date: e.accrualDate,
      thirdPartyIdType: party.type,
      thirdPartyId: party.id,
      thirdPartyName: party.name,
      description: (e.description ?? '').slice(0, 250),
      costCenter: s.costCenter,
    };
    // [cuenta, débito, crédito] del movimiento normal; un reverso invierte débitos y créditos.
    const raw: [string, number, number][] =
      e.kind === 'income'
        ? [
            [counterpart, gross - withholding, 0],
            [whAccount, withholding, 0],
            [account, 0, gross - vat],
            [vatAccount, 0, vat],
          ]
        : [
            [account, gross - vat, 0],
            [vatAccount, vat, 0],
            [counterpart, 0, gross - withholding],
            [whAccount, 0, withholding],
          ];
    for (const [acc, debit, credit] of raw) {
      if (!debit && !credit) continue;
      const [d, c] = e.reversesEntryId ? [credit, debit] : [debit, credit];
      lines.push({ ...base, account: acc, debitMinor: d, creditMinor: c });
    }
  }

  const issues: JournalIssue[] = [];
  for (const [name, count] of unmapped) issues.push({ level: 'error', message: `La categoría "${name}" no tiene cuenta contable`, count });
  if (noCounterpart) issues.push({ level: 'error', message: 'Falta la cuenta de contrapartida (banco o pasarela)', count: noCounterpart });
  for (const [label, count] of missingSplit) issues.push({ level: 'warning', message: `Sin cuenta de ${label}: el valor queda dentro del ingreso o gasto`, count });
  if (noTaxId) issues.push({ level: 'warning', message: 'Gastos sin documento del proveedor (NIT o cédula)', count: noTaxId });

  const totalDebit = lines.reduce((sum, l) => sum + l.debitMinor, 0);
  const totalCredit = lines.reduce((sum, l) => sum + l.creditMinor, 0);
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(lines.map((l) => [l.voucherNumber, l.date, l.account, l.thirdPartyId, l.debitMinor, l.creditMinor])))
    .digest('hex');
  return { lines, issues, totalDebit, totalCredit, balanced: totalDebit === totalCredit, fingerprint };
}
