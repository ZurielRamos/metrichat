import { writeFileSync } from 'fs';
import { DataSource } from 'typeorm';
import { splitFullDigits, digitsOnly, normalizeCountryCode } from '../common/phone.util';

/**
 * Separa el indicativo del teléfono en todos los contactos de todas las cuentas.
 *
 *   antes:  phone = "573045718630"            country_code = NULL
 *   después: phone = "3045718630"             country_code = "+57"
 *
 * Por defecto NO escribe nada (simulación): genera un CSV con lo que haría cada contacto. Para
 * aplicar los cambios hay que pasar `--apply`.
 *
 *   npx ts-node -r tsconfig-paths/register src/migrations/run-migration.ts --only=017
 *   npx ts-node -r tsconfig-paths/register src/migrations/run-migration.ts --only=017 --apply
 *
 * Opciones:
 *   --apply                       Escribe los cambios (con respaldo y en transacciones por lote).
 *   --ten-digit-country=+1        Indicativo para los números de 10 dígitos sin prefijo, que son
 *                                 ambiguos. Sin esta opción se dejan sin tocar y se reportan.
 *   --report=ruta.csv             Dónde guardar el reporte (por defecto ./phone-migration-017.csv).
 *   --tenant=<uuid>               Limita la migración a una cuenta.
 *
 * Qué hace con cada contacto que tiene teléfono y no tiene indicativo:
 *   - Reconoce el país por el prefijo del número (57, 1, 52, 593...) y los separa.
 *   - Los de 10 dígitos sin prefijo se asignan solo con `--ten-digit-country`.
 *   - Lo que no se puede resolver se deja intacto y aparece en el reporte como "revisar".
 *
 * Al aplicar:
 *   - Respalda `id, phone, country_code` en `clients_phone_backup_017` antes de tocar nada.
 *   - Se niega a continuar si, tras separar, dos contactos de una misma cuenta quedan con el mismo
 *     número completo.
 *   - Cambia el índice único `uq_clients_tenant_phone` para que compare el número completo
 *     (indicativo + número), igual que antes, pero sobre las dos columnas.
 *
 * Es seguro repetirla: solo toca contactos sin indicativo.
 */

const BATCH = 500;
const BACKUP_TABLE = 'clients_phone_backup_017';

export const PHONE_UNIQUE_INDEX_SQL = `
  CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_tenant_phone
  ON clients (
    tenant_id,
    (regexp_replace(COALESCE(country_code, ''), '\\D', '', 'g') || regexp_replace(phone, '\\D', '', 'g'))
  )
  WHERE phone IS NOT NULL AND phone <> ''
`;

type Plan = {
  id: string;
  tenantId: string;
  tenantName: string;
  original: string;
  status: 'split' | 'ten_digit_assigned' | 'review';
  countryCode: string | null;
  phone: string | null;
  reason: string;
};

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function planFor(
  row: { id: string; tenant_id: string; tenant_name: string; phone: string },
  tenDigitCountry: string | null,
): Plan {
  const base = { id: row.id, tenantId: row.tenant_id, tenantName: row.tenant_name, original: row.phone };
  const digits = digitsOnly(row.phone);
  const hasPlus = /^\s*(\+|00)/.test(row.phone);

  if (!digits) return { ...base, status: 'review', countryCode: null, phone: null, reason: 'Sin dígitos' };

  // Número nacional sin prefijo (10 dígitos sin "+"): ambiguo entre Colombia, EE. UU. y otros.
  // Se resuelve primero como internacional solo si empieza con +; los de 10 dígitos exactos van aparte.
  if (!hasPlus && digits.length === 10) {
    if (tenDigitCountry) {
      return {
        ...base,
        status: 'ten_digit_assigned',
        countryCode: tenDigitCountry,
        phone: digits,
        reason: `10 dígitos sin prefijo, se asigna ${tenDigitCountry}`,
      };
    }
    return { ...base, status: 'review', countryCode: null, phone: null, reason: '10 dígitos sin prefijo (ambiguo)' };
  }

  const split = splitFullDigits(row.phone);
  if (!split) return { ...base, status: 'review', countryCode: null, phone: null, reason: 'No se reconoce el país' };
  return { ...base, status: 'split', countryCode: split.countryCode, phone: split.phone, reason: 'Prefijo reconocido' };
}

export async function splitPhoneCountryCode(dataSource: DataSource): Promise<void> {
  const apply = process.argv.includes('--apply');
  const tenant = arg('tenant') ?? null;
  const reportPath = arg('report') ?? './phone-migration-017.csv';
  const tenRaw = arg('ten-digit-country');
  const tenDigitCountry = tenRaw ? normalizeCountryCode(tenRaw) : null;
  if (tenRaw && !tenDigitCountry) throw new Error(`--ten-digit-country inválido: ${tenRaw}`);

  console.log(`[Migration] 017 Separar indicativo del teléfono (${apply ? 'APLICAR' : 'SIMULACIÓN, no escribe'})`);

  const rows: Array<{ id: string; tenant_id: string; tenant_name: string; phone: string }> = await dataSource.query(
    `SELECT c.id, c.tenant_id, COALESCE(t.name, '') AS tenant_name, c.phone
       FROM clients c LEFT JOIN tenants t ON t.id = c.tenant_id
      WHERE c.phone IS NOT NULL AND c.phone <> '' AND (c.country_code IS NULL OR c.country_code = '')
        AND ($1::uuid IS NULL OR c.tenant_id = $1::uuid)
      ORDER BY c.tenant_id, c.id`,
    [tenant],
  );
  const plans = rows.map((r) => planFor(r, tenDigitCountry));
  const resolved = plans.filter((p) => p.status !== 'review');
  const review = plans.filter((p) => p.status === 'review');

  // Colisiones: dos contactos de la misma cuenta que quedarían con el mismo número completo
  // (incluye contactos que ya tenían indicativo).
  const existing: Array<{ tenant_id: string; full: string }> = await dataSource.query(
    `SELECT tenant_id, regexp_replace(country_code, '\\D', '', 'g') || regexp_replace(phone, '\\D', '', 'g') AS full
       FROM clients
      WHERE phone IS NOT NULL AND phone <> '' AND country_code IS NOT NULL AND country_code <> ''`,
  );
  const seen = new Map<string, number>();
  for (const e of existing) seen.set(`${e.tenant_id}|${e.full}`, 1);
  const collisions: string[] = [];
  for (const p of resolved) {
    const key = `${p.tenantId}|${digitsOnly(p.countryCode)}${p.phone}`;
    if (seen.has(key)) collisions.push(`${p.id} (${p.original})`);
    seen.set(key, 1);
  }

  const byStatus = (s: Plan['status']) => plans.filter((p) => p.status === s).length;
  console.log(`[Migration] 017 Contactos con teléfono sin indicativo: ${plans.length}`);
  console.log(`[Migration] 017   separables por prefijo: ${byStatus('split')}`);
  console.log(`[Migration] 017   10 dígitos asignados:   ${byStatus('ten_digit_assigned')}`);
  console.log(`[Migration] 017   a revisar (sin tocar):  ${review.length}`);
  console.log(`[Migration] 017   colisiones de número:   ${collisions.length}`);

  const perTenant = new Map<string, { name: string; total: number; ok: number; review: number }>();
  for (const p of plans) {
    const t = perTenant.get(p.tenantId) ?? { name: p.tenantName, total: 0, ok: 0, review: 0 };
    t.total++;
    if (p.status === 'review') t.review++;
    else t.ok++;
    perTenant.set(p.tenantId, t);
  }
  for (const t of perTenant.values()) {
    console.log(`[Migration] 017   · ${t.name || '(sin nombre)'}: ${t.total} (${t.ok} listos, ${t.review} a revisar)`);
  }

  const header = 'id,cuenta,telefono_original,estado,indicativo_nuevo,telefono_nuevo,motivo\n';
  writeFileSync(
    reportPath,
    header +
      plans
        .map((p) => [p.id, p.tenantName, p.original, p.status, p.countryCode, p.phone, p.reason].map(csvCell).join(','))
        .join('\n') +
      '\n',
  );
  console.log(`[Migration] 017 Reporte: ${reportPath}`);

  if (!apply) {
    console.log('[Migration] 017 Simulación terminada. Revisa el reporte y ejecuta con --apply para aplicar.');
    return;
  }

  if (collisions.length) {
    throw new Error(
      `Hay ${collisions.length} contactos que quedarían duplicados al separar el indicativo. Primero hay que fusionarlos o corregirlos. Ejemplos: ${collisions.slice(0, 5).join(', ')}`,
    );
  }

  await dataSource.query(
    `CREATE TABLE IF NOT EXISTS ${BACKUP_TABLE} (
       id uuid PRIMARY KEY,
       phone varchar,
       country_code varchar,
       backed_up_at timestamptz NOT NULL DEFAULT now()
     )`,
  );

  let done = 0;
  for (let i = 0; i < resolved.length; i += BATCH) {
    const chunk = resolved.slice(i, i + BATCH);
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const ids = chunk.map((p) => p.id);
      await runner.query(
        `INSERT INTO ${BACKUP_TABLE} (id, phone, country_code)
         SELECT id, phone, country_code FROM clients WHERE id = ANY($1::uuid[])
         ON CONFLICT (id) DO NOTHING`,
        [ids],
      );
      await runner.query(
        `UPDATE clients c
            SET phone = v.phone, country_code = v.country_code, updated_at = c.updated_at
           FROM (SELECT unnest($1::uuid[]) AS id, unnest($2::text[]) AS phone, unnest($3::text[]) AS country_code) v
          WHERE c.id = v.id AND (c.country_code IS NULL OR c.country_code = '')`,
        [ids, chunk.map((p) => p.phone), chunk.map((p) => p.countryCode)],
      );
      await runner.commitTransaction();
      done += chunk.length;
      console.log(`[Migration] 017 actualizados ${done}/${resolved.length}`);
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }

  // Índice único sobre el número completo. Se reemplaza el anterior (que solo miraba `phone`).
  console.log('[Migration] 017 Reemplazando el índice único uq_clients_tenant_phone');
  await dataSource.query('DROP INDEX IF EXISTS uq_clients_tenant_phone');
  await dataSource.query(PHONE_UNIQUE_INDEX_SQL);

  if (review.length) {
    console.log(`[Migration] 017 Quedan ${review.length} contactos sin indicativo para corregir a mano (ver reporte).`);
  }
  console.log('[Migration] 017 Listo');
}
