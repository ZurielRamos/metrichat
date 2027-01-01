import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import { formalizeTenantRoles } from './001-formalize-tenant-roles.migration';
import { addTenantFeatures } from './005-add-tenant-features.migration';
import { addConversationFlows } from './006-add-conversation-flows.migration';
import { addFlowLinks } from './007-add-flow-links.migration';
import { addFlowTimers } from './008-add-flow-timers.migration';
import { addFlowTriggers } from './009-add-flow-triggers.migration';
import { dropLegacyProjects } from './010-drop-legacy-projects.migration';
import { activateVerifiedEmailInboxes } from './013-activate-verified-email-inboxes.migration';
import { addConversationTiming } from './014-conversation-timing.migration';
import { addConversationAssignment } from './015-conversation-assignment.migration';
import { addConversionAttribution } from './016-conversion-attribution.migration';
import { splitPhoneCountryCode } from './017-split-phone-country-code.migration';
import { addPlatformRoles } from './018-platform-roles.migration';
import { addTenantSupportRole } from './019-tenant-support-role.migration';
import { addFinanceLedger } from './020-finance-ledger.migration';
import { platformUsersWithoutMemberships } from './021-platform-users-without-memberships.migration';

dotenv.config();

/**
 * Runner de migraciones.
 * Ejecutar con: npx ts-node -r tsconfig-paths/register src/migrations/run-migration.ts
 *
 * Para ejecutar solo una (o varias) migraciones, p. ej. la 014 sobre una base que ya tiene las
 * anteriores:   ... run-migration.ts --only=014        (varias: --only=013,014)
 */
const MIGRATIONS: Array<{ id: string; run: (ds: DataSource) => Promise<void> }> = [
  { id: '001', run: formalizeTenantRoles },
  { id: '005', run: addTenantFeatures },
  { id: '006', run: addConversationFlows },
  { id: '007', run: addFlowLinks },
  { id: '008', run: addFlowTimers },
  { id: '009', run: addFlowTriggers },
  { id: '010', run: dropLegacyProjects },
  { id: '013', run: activateVerifiedEmailInboxes },
  { id: '014', run: addConversationTiming },
  { id: '015', run: addConversationAssignment },
  { id: '016', run: addConversionAttribution },
  { id: '017', run: splitPhoneCountryCode },
  { id: '018', run: addPlatformRoles },
  { id: '019', run: addTenantSupportRole },
  { id: '020', run: addFinanceLedger },
  { id: '021', run: platformUsersWithoutMemberships },
];

function selectedMigrations() {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return MIGRATIONS;
  const wanted = new Set(arg.slice('--only='.length).split(',').map((v) => v.trim()).filter(Boolean));
  const unknown = [...wanted].filter((id) => !MIGRATIONS.some((m) => m.id === id));
  if (unknown.length) throw new Error(`Migración desconocida: ${unknown.join(', ')}. Disponibles: ${MIGRATIONS.map((m) => m.id).join(', ')}`);
  return MIGRATIONS.filter((m) => wanted.has(m.id));
}

async function run() {
  const migrations = selectedMigrations();
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'supergiros',
  });
  await dataSource.initialize();
  console.log(`[Runner] Conexión establecida con ${dataSource.options.database}. Migraciones: ${migrations.map((m) => m.id).join(', ')}`);
  try {
    for (const m of migrations) await m.run(dataSource);
  } finally {
    await dataSource.destroy();
    console.log('[Runner] Conexión cerrada');
  }
}
run().catch((err) => {
  console.error('[Runner] Error fatal:', err);
  process.exit(1);
});
