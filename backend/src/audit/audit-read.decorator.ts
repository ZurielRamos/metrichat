import { SetMetadata } from '@nestjs/common';

export const AUDIT_READ_KEY = 'auditRead';

/**
 * Marca una lectura de datos personales (contacto, conversación, exportación). Cuando la hace
 * personal de la plataforma queda en el registro de auditoría de la cuenta; las demás lecturas no.
 */
export const AuditRead = () => SetMetadata(AUDIT_READ_KEY, true);
