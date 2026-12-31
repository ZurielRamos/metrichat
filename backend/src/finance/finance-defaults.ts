import { FinanceKind } from './entities/finance.entity';

export interface DefaultCategory {
  code: string;
  name: string;
  kind: FinanceKind;
  parent?: string;
}

/** Categorías del sistema. El código las referencia (p. ej. los ingresos automáticos de pagos). */
export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { code: 'income', name: 'Ingresos', kind: 'income' },
  { code: 'income.subscriptions', name: 'Suscripciones de planes', kind: 'income', parent: 'income' },
  { code: 'income.credit_packages', name: 'Paquetes de créditos', kind: 'income', parent: 'income' },
  { code: 'income.services', name: 'Servicios e implementación', kind: 'income', parent: 'income' },
  { code: 'income.refunds_received', name: 'Reembolsos recibidos', kind: 'income', parent: 'income' },
  { code: 'income.other', name: 'Otros ingresos', kind: 'income', parent: 'income' },

  { code: 'expense', name: 'Egresos', kind: 'expense' },
  { code: 'expense.infrastructure', name: 'Infraestructura (hosting, base de datos, CDN)', kind: 'expense', parent: 'expense' },
  { code: 'expense.ai_apis', name: 'APIs de inteligencia artificial', kind: 'expense', parent: 'expense' },
  { code: 'expense.messaging', name: 'Mensajería (WhatsApp, email, SMS)', kind: 'expense', parent: 'expense' },
  { code: 'expense.tools', name: 'Herramientas y software', kind: 'expense', parent: 'expense' },
  { code: 'expense.gateway_fees', name: 'Comisiones de pasarela de pago', kind: 'expense', parent: 'expense' },
  { code: 'expense.marketing', name: 'Marketing y publicidad', kind: 'expense', parent: 'expense' },
  { code: 'expense.payroll', name: 'Nómina y contratistas', kind: 'expense', parent: 'expense' },
  { code: 'expense.taxes', name: 'Impuestos', kind: 'expense', parent: 'expense' },
  { code: 'expense.tax_withholdings', name: 'Retenciones practicadas por pasarelas (anticipo de impuestos)', kind: 'expense', parent: 'expense' },
  { code: 'expense.legal_accounting', name: 'Legal y contable', kind: 'expense', parent: 'expense' },
  { code: 'expense.customer_refunds', name: 'Reembolsos a clientes', kind: 'expense', parent: 'expense' },
  { code: 'expense.other', name: 'Otros egresos', kind: 'expense', parent: 'expense' },
];

export const DOCUMENT_TYPES = ['invoice', 'support_document', 'receipt', 'payroll', 'tax_form', 'other'] as const;
export const VENDOR_KINDS = ['supplier', 'customer', 'payment_provider', 'tax_authority'] as const;
