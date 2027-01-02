import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { resolvePlatformRole } from '../auth/platform-permissions';
import { AUDIT_READ_KEY } from './audit-read.decorator';
import { AuditService } from './audit.service';
import { TenantAuditService } from './tenant-audit.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Rutas propias de la sesión de la persona: no son una acción sobre una cuenta. */
// `/api/admin/accounts` registra cada cambio con su motivo en su propio servicio (no se duplica aquí).
const IGNORED_PREFIXES = ['/api/auth/', '/api/notifications', '/api/devices', '/api/admin/accounts'];
const MAX_FIELDS = 40;

type Req = {
  method?: string;
  path?: string;
  url?: string;
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  route?: { path?: string };
  user?: any;
  auditTenantId?: string;
};

const asUuid = (v: unknown): string | null => (typeof v === 'string' && UUID_RE.test(v) ? v : null);
const header = (req: Req, name: string): string | null => {
  const v = req.headers?.[name];
  return (Array.isArray(v) ? v[0] : v) || null;
};

/**
 * Registro de todo lo que hace el personal de la plataforma (soporte u owner) dentro de las cuentas.
 *
 * - Toda escritura (POST/PUT/PATCH/DELETE) queda en `tenant_audit_logs` de la cuenta, con la persona
 *   (nombre y correo), su rol, IP y navegador, la ruta, el recurso afectado y si salió bien o falló.
 * - Las lecturas solo se registran si la ruta lleva `@AuditRead()` (datos personales, exportaciones).
 * - Nunca guarda valores del cuerpo de la petición: solo los nombres de los campos que se enviaron.
 * - Si la cuenta no se puede determinar, el hecho se guarda en la auditoría de plataforma para no perderlo.
 *
 * Una persona que además es miembro real de la cuenta (con un rol propio) no se registra aquí:
 * actúa como cualquier otro miembro.
 */
@Injectable()
export class PlatformActivityInterceptor implements NestInterceptor {
  private readonly logger = new Logger(PlatformActivityInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tenantAudit: TenantAuditService,
    private readonly platformAudit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req: Req = context.switchToHttp().getRequest();
    const platformRole = resolvePlatformRole(req.user);
    if (!platformRole) return next.handle();

    const method = String(req.method ?? '').toUpperCase();
    const path = String(req.path ?? req.url ?? '');
    if (IGNORED_PREFIXES.some((p) => path.startsWith(p))) return next.handle();

    const isWrite = !SAFE_METHODS.has(method);
    const isAuditedRead = !!this.reflector.getAllAndOverride<boolean>(AUDIT_READ_KEY, [context.getHandler(), context.getClass()]);
    if (!isWrite && !isAuditedRead) return next.handle();

    const res = context.switchToHttp().getResponse();
    return next.handle().pipe(
      tap({
        next: () => void this.record(req, method, isWrite, 'ok', res?.statusCode ?? 200),
        error: (err) => void this.record(req, method, isWrite, 'error', typeof err?.getStatus === 'function' ? err.getStatus() : 500),
      }),
    );
  }

  /** Cuenta sobre la que actúa la petición, o null si no se puede determinar. */
  static resolveTenantId(req: Req): string | null {
    const fromGuard = asUuid(req.auditTenantId);
    if (fromGuard) return fromGuard;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const direct = asUuid(req.params?.tenantId) ?? asUuid(req.query?.tenantId) ?? asUuid(body.tenantId);
    if (direct) return direct;
    const slug = req.params?.slug;
    if (typeof slug === 'string') {
      return req.user?.tenantRoles?.find((tr: any) => tr?.tenant?.slug === slug)?.tenantId ?? null;
    }
    return null;
  }

  private async record(req: Req, method: string, isWrite: boolean, outcome: 'ok' | 'error', statusCode: number) {
    try {
      const user = req.user;
      const tenantId = PlatformActivityInterceptor.resolveTenantId(req);
      const membership = tenantId ? user.tenantRoles?.find((tr: any) => tr.tenantId === tenantId) : null;
      // Miembro real de la cuenta (no la membresía virtual de soporte): actúa como cualquier miembro.
      if (membership && !membership.virtual && membership.role !== 'support') return;

      const platformRole = resolvePlatformRole(user);
      const routePath = String(req.route?.path ?? req.path ?? '');
      const params = Object.values(req.params ?? {});
      const targetId = params.map(asUuid).find((v): v is string => !!v) ?? null;
      const segments = routePath.replace(/^\/api\//, '').split('/').filter((s) => s && !s.startsWith(':'));
      const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? Object.keys(req.body as object).slice(0, MAX_FIELDS) : [];
      const metadata = {
        method,
        route: routePath,
        outcome,
        statusCode,
        ...(isWrite && body.length ? { fields: body } : {}),
      };
      const actor = {
        actorType: 'user' as const,
        actorId: user.id as string,
        actorLabel: `${user.name} (${user.email})`.slice(0, 255),
        actorRole: membership?.role ?? platformRole,
        viaPlatform: true,
        ip: (req.ip ?? null)?.toString().slice(0, 64) ?? null,
        userAgent: header(req, 'user-agent')?.slice(0, 255) ?? null,
        requestId: header(req, 'x-request-id')?.slice(0, 64) ?? null,
      };
      const action = `platform.${isWrite ? 'write' : 'read'}`;
      const targetType = segments[0] ?? 'request';

      if (tenantId) {
        await this.tenantAudit.log({ tenantId, ...actor, action, targetType, targetId, metadata });
      } else if (platformRole === 'platform_support') {
        // El soporte no debería tocar nada fuera de una cuenta: si ocurre, queda a la vista de la plataforma.
        await this.platformAudit.log({
          adminUserId: user.id,
          adminEmail: user.email,
          action: `${action}.untenanted`,
          targetType,
          targetId,
          targetLabel: routePath.slice(0, 255),
          metadata,
        });
      }
    } catch (err) {
      // Nunca debe romper la petición, pero un fallo de auditoría se debe notar.
      this.logger.error(`No se pudo registrar la actividad de plataforma: ${(err as Error).message}`);
    }
  }
}
