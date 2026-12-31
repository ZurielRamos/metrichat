# Diseño técnico: Contabilidad de plataforma, roles de plataforma y rol `support`

Estado: **propuesta para aprobación** (no hay código escrito).

## 0. Alcance y decisiones ya tomadas

- Libro de movimientos (control de gestión), con datos preparados para el contador. No se construye PUC, partida doble ni factura electrónica DIAN; se integra después con un software contable (Siigo, Alegra, World Office).
- Moneda base: **COP**. Se conserva siempre moneda y monto originales.
- Pagos: Mercado Pago (Colombia, ya existe) más una capa de proveedores para sumar un Merchant of Record, Stripe o PayPal.
- Roles de plataforma separados de los roles de tenant.
- Nuevo rol de tenant `support`: sin cuota, todas las acciones salvo eliminar tenant, facturación y transferir propiedad; asignado solo por la plataforma; todo auditado.

## 1. Estado actual relevante

| Tema | Hoy |
|---|---|
| Acceso al admin | `user.isSuperAdmin` (booleano) + `SuperAdminGuard`. |
| Roles de tenant | `TenantRole`: owner, admin, agent, viewer. `user_tenants.role` con `CHECK` (migración 001). |
| Cuota de usuarios | `tenant.maxAgents`. `invite-agent.controller.ts` cuenta `user_tenants` activos y pendientes. `subscriptions.service.ts:240` expone `members`. |
| Auditoría | `tenant_audit_logs` (`actorLabel` = email), `admin_audit_logs`. Solo 4 puntos llaman a `log()`. |
| Pagos | `credit_purchases` (`amountCop`, `exchangeRate`, `mpPaymentId`), `tenant_subscriptions`, `auto_renewals`, `mercadopago.service.ts`, webhook en `subscriptions.controller.ts`. |
| Migraciones | Scripts en `backend/src/migrations` ejecutados con `run-migration.ts` (revisar si `synchronize` está activo en `getDatabaseConfig`). |
| Admin front | `frontend/src/pages/admin/*` (Accounts, Billing, Users, Providers, Settings, Dashboard). |

## 2. Fase 0: Roles

### 2.1 Roles de plataforma

Tabla `platform_roles` (un usuario puede tener un rol de plataforma):

| Columna | Tipo |
|---|---|
| user_id | uuid, único, FK users |
| role | `platform_owner` \| `platform_finance` \| `platform_support` \| `platform_viewer` |
| granted_by, created_at | |

Permisos (constante en código, no en base de datos):

| Permiso | owner | finance | support | viewer |
|---|:-:|:-:|:-:|:-:|
| `platform.roles.manage` | ✔ | | | |
| `finance.read` | ✔ | ✔ | | ✔ |
| `finance.write` | ✔ | ✔ | | |
| `finance.close` | ✔ | | | |
| `tenants.read` | ✔ | ✔ | ✔ | ✔ |
| `tenants.support` (asignarse como support) | ✔ | | ✔ | |
| `tenants.manage` (crear, suspender, plan) | ✔ | | | |
| `settings.manage` (planes, créditos) | ✔ | | | |

- Decorador `@RequirePlatformPermission('finance.read')` y guard `PlatformPermissionGuard`.
- Migración: todo `isSuperAdmin = true` pasa a `platform_owner`. `SuperAdminGuard` se mantiene mientras haya rutas sin migrar; después se retira.
- El JWT/`ApiTokenGuard` carga `platformRole` y `permissions` en `request.user`.

### 2.2 Rol de tenant `support`

- `TenantRole.SUPPORT = 'support'`. Se amplía el `CHECK` de `user_tenants.role` (migración nueva).
- **Quién lo tiene:** todo usuario con rol de plataforma `platform_support` entra a cualquier cuenta activa como `support`, sin asignación por cuenta. Se implementa como membresía virtual (`virtual: true`) añadida a `tenantRoles` al autenticar (con caché de 30 s de la lista de cuentas); no existe fila en `user_tenants`. El `platform_owner` conserva su acceso total propio. `support` no se puede asignar por cuenta (`assignTenant` y `syncTenants` lo rechazan) y el tenant no puede cambiarlo ni quitarlo.
- **Sin cuota:** nuevo helper `countBillableMembers(tenantId)` que excluye `role = 'support'`, usado en `invite-agent`, `subscriptions.service` (`members`), activación de pendientes y cualquier validación contra `maxAgents`.
- **Permisos:** `isAdminRole` incluye `support`, por lo que puede hacer cualquier acción operativa. Quedan fuera: comprar planes y créditos (`canManageBilling`), eliminar el tenant (solo superadmin), y cambiar o quitar al propietario. No recibe avisos de administrador (`ADMIN_ROLES` no lo incluye). La prueba vencida no le bloquea las escrituras.
- **Visibilidad en Team:** sección aparte "Soporte" con etiqueta, solo lectura para el cliente.

### 2.3 Auditoría completa

Hoy solo 4 llamadas escriben auditoría; "completamente auditable" exige un mecanismo central:

1. **Interceptor global `TenantActionAuditInterceptor`:** para toda petición de escritura (POST/PUT/PATCH/DELETE) de un usuario con rol `support` (y de plataforma sobre un tenant), registra en `tenant_audit_logs`: tenant, actor, método, ruta normalizada, `targetType/targetId` cuando se pueden inferir, IP, user-agent y resultado (éxito o error). Nunca guarda el body completo; solo una lista de campos modificados (nombres, no valores sensibles).
2. **Lecturas sensibles:** se registran las lecturas de datos personales (exportaciones, detalle de contactos, conversaciones) cuando las hace `support`.
3. **Columnas nuevas en `tenant_audit_logs`:** `actor_role` (varchar), `via_platform` (boolean, indexado; true si actuó personal de la plataforma), `ip`, `user_agent`, `request_id`.
4. **Autoría en mensajes y conversaciones:** los mensajes enviados y las acciones sobre conversaciones por `support` guardan `sent_by_user_id` y `sent_via_support = true`. En la UI se muestran como "Soporte · Nombre". Hay que revisar los módulos de `chats`, `campaigns`, `records`, `automatizaciones` y `conversions` para ubicar los campos de autor existentes.
5. **Vista para el cliente:** pestaña "Actividad" en el tenant con filtro "Soporte". Para la plataforma, vista global en el admin.
6. Los logs son append-only: sin endpoints de edición o borrado.

### 2.4 Verificación en dos pasos (implementada)
- Obligatoria para todo usuario con rol de plataforma (incluido `isSuperAdmin`). TOTP (RFC 6238, apps autenticadoras) más 10 códigos de recuperación de un solo uso (se guardan solo sus huellas SHA-256).
- El secreto se guarda cifrado con AES-256-GCM. Clave: `TWO_FACTOR_ENCRYPTION_KEY` (recomendado) o, si no existe, `JWT_SECRET`. Cambiar la clave invalida todas las configuraciones (habría que reiniciarlas).
- **Regla central:** los permisos de plataforma (y el acceso de soporte a todas las cuentas) solo existen en una sesión verificada (`mfa: true` en el JWT). Sin ella la persona entra solo a sus propias cuentas. Las sesiones anteriores a este cambio pierden los permisos hasta volver a entrar.
- Flujo: contraseña o Google → si la verificación está activa, se devuelve un token de desafío de 5 minutos (no es sesión) → `POST /auth/2fa/verify` con el código → sesión verificada. Si aún no está configurada, la sesión llega sin permisos de plataforma y el cliente lleva a `/seguridad/verificacion`.
- Un código no se puede reusar (se guarda el último paso de tiempo aceptado). Tras 5 códigos errados seguidos se bloquea 15 minutos. Los códigos inválidos responden 400 para que el cliente no cierre la sesión.
- Correo de aviso al activar, al usar un código de recuperación, al regenerarlos y cuando un owner la reinicia. Un owner puede reiniciar la de otra persona (no la propia), con auditoría.
- Los tokens de API no pasan por el segundo paso: ya no llevan privilegios de plataforma ni `isSuperAdmin`.
- **Métodos:** llaves de acceso (WebAuthn: huella, Face ID, Windows Hello, YubiKey, llaves sincronizadas), app autenticadora, código por correo, código por WhatsApp y códigos de recuperación. Política: al menos un método fuerte (llave o app); correo y WhatsApp solo como respaldo y se agregan con la verificación ya activa. No se puede quitar el último método fuerte. Cada persona elige su método preferido; al entrar puede cambiar a cualquier otro.
- Tablas: `user_mfa_methods` (llaves y respaldos) y `two_factor_codes` (códigos de correo/WhatsApp, solo su huella; 10 minutos, 5 intentos, un envío por minuto y propósito, 5 por hora).
- Configuración: `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGINS` (por defecto, el dominio de `FRONTEND_URL`). Las llaves quedan atadas a ese dominio: cambiarlo invalida las registradas. WhatsApp usa el número propio de la plataforma con la API de WhatsApp Cloud: `WHATSAPP_2FA_PHONE_NUMBER_ID`, `WHATSAPP_2FA_ACCESS_TOKEN`, `WHATSAPP_2FA_TEMPLATE` (plantilla de categoría autenticación con el código en `{{1}}`), `WHATSAPP_2FA_TEMPLATE_LANG` (por defecto `es`) y `WHATSAPP_2FA_TEMPLATE_BUTTON` (`false` si la plantilla no tiene botón "Copiar código"). Sin esas variables, WhatsApp aparece como no disponible.
- SMS como respaldo, enviado por Labsmobile con las credenciales de la plataforma (`LABSMOBILE_USERNAME`, `LABSMOBILE_TOKEN`, las mismas de las campañas) y el remitente opcional `SMS_2FA_SENDER`. Es el respaldo menos seguro (duplicado de SIM), por eso no puede ser el único método.
- Sin aprobación por notificación (no hay app móvil).
- El número de WhatsApp o SMS es un dato del método de verificación, no del perfil, y siempre se confirma con un código antes de usarse. Un cambio de número guarda el nuevo como `pending_phone`: el actual sigue recibiendo códigos hasta que se confirma el nuevo, y el cambio se puede cancelar.
- Cada alta, baja o cambio de un método envía un aviso de seguridad al correo y queda en la auditoría.
- **Plazo de gracia** (`TWO_FACTOR_GRACE_DAYS`, 7 por defecto, 0 = obligatoria de inmediato). Se fija en `users.two_factor_grace_until` la primera vez que se necesita: al recibir un rol de plataforma o, para quien ya lo tenía, en su primer ingreso; volver a entrar no lo extiende. Durante el plazo la sesión conserva el rol de plataforma con `twoFactorGrace` y sin `isSuperAdmin`: puede usar el panel, pero no tiene los permisos críticos (`platform.roles.manage`, `finance.close`, `tenants.support`), ni acceso a las cuentas de clientes, ni puede cambiar `isSuperAdmin` desde la edición de usuarios. Esos rechazos responden `code: TWO_FACTOR_REQUIRED`. Aviso en todas las pantallas con la fecha límite (rojo en los últimos 2 días). Al vencer, la sesión pierde los permisos de plataforma hasta configurarla. Un reinicio hecho por un owner no da plazo.

## 3. Fase 1: Libro de movimientos

Convenciones: montos como `bigint` en unidades menores de su moneda (centavos), excepto las columnas de tasa (`numeric(18,8)`). IDs uuid. `created_at`, `created_by`.

### 3.1 Tablas

**`finance_categories`**: `id, parent_id, name, kind ('income'|'expense'), code (único, p. ej. 'income.subscriptions'), is_system, is_active`.
Semilla (system):
- Ingresos: suscripciones, paquetes de créditos, servicios/implementación, reembolsos recibidos, otros.
- Egresos: infraestructura (hosting, DB, CDN), APIs de IA, mensajería (WhatsApp, email, SMS), herramientas SaaS, comisiones de pasarela, marketing, nómina y contratistas, impuestos, legal y contable, reembolsos a clientes, otros.

**`finance_vendors`**: `id, name, kind ('supplier'|'customer'|'payment_provider'|'tax_authority'), country, tax_id_type, tax_id, email, notes, is_active`.

**`finance_entries`** (libro, inmutable):
| Columna | Notas |
|---|---|
| `id`, `entry_number` | consecutivo legible (`MOV-2026-000123`) por secuencia. |
| `kind` | `income` \| `expense`. |
| `category_id`, `vendor_id` | |
| `tenant_id` | opcional: ingreso o costo atribuible a un cliente. |
| `status` | `pending` \| `posted` \| `void`. |
| `accrual_date`, `paid_date` | devengo y pago. |
| `currency` | ISO 4217 del monto original. |
| `amount_minor` | bruto en moneda original. |
| `tax_amount_minor`, `withholding_minor` | impuestos y retenciones, nullable. |
| `fee_amount_minor` | comisión de la pasarela, si aplica. |
| `fx_rate`, `fx_source`, `fx_date` | moneda original → COP. |
| `amount_base_minor` | equivalente en COP, calculado y fijado al registrar. |
| `source` | `manual` \| `payment_provider` \| `recurring` \| `system`. |
| `external_provider`, `external_ref` | único junto con `source` (idempotencia). |
| `document_type`, `document_number` | factura, documento soporte, recibo. |
| `attachment_id` | comprobante (usa `upload`/`media`). |
| `reverses_entry_id` | para anulaciones y ajustes. |
| `recurring_rule_id` | origen si es recurrente. |
| `notes`, `metadata jsonb` | |

Reglas: sin `UPDATE`/`DELETE` salvo cambiar `pending → posted` y adjuntar comprobante; la corrección se hace con un movimiento de reverso. Se refuerza con triggers en la base de datos. `amount_minor > 0` siempre; el signo lo da `kind`.

**`finance_recurring_rules`**: `id, name, kind, category_id, vendor_id, currency, amount_minor, frequency ('monthly'|'quarterly'|'yearly'), day_of_month, next_run_at, end_at, is_active, auto_post`.
Un job en BullMQ (ya está en el proyecto) genera los movimientos con `external_ref = rule_id + período` para que sea idempotente.

**`finance_period_closes`**: `id, period ('2026-05'), closed_by, closed_at, reopened_by, reopened_at, note`. No se pueden crear movimientos con `accrual_date` en un período cerrado; solo `platform_owner` cierra o reabre, y queda auditado.

**`finance_audit_logs`** (o reutilizar `admin_audit_logs`): toda acción financiera con actor.

**`fx_rates`**: `date, from_currency, to_currency, rate, source`. Se alimenta del `exchange-rate.service.ts` existente y se guarda el histórico diario.

### 3.2 Servicio
`FinanceModule` con `FinanceLedgerService` (único punto de escritura), `FinanceReportsService`, `FinanceRecurringService`, `FinanceFxService`. Toda escritura valida: permiso, período abierto, moneda y tasa, idempotencia y auditoría, dentro de una transacción.

### 3.3 API (`/admin/finance/*`, permisos entre paréntesis)
- `GET /entries` (read), `POST /entries` (write), `POST /entries/:id/void` (write, crea reverso), `POST /entries/:id/attachment` (write).
- `GET/POST/PATCH /categories`, `/vendors`, `/recurring` (write).
- `GET /periods`, `POST /periods/:period/close`, `POST /periods/:period/reopen` (close).
- `GET /reports/summary`, `/reports/pnl`, `/reports/cashflow`, `/reports/by-category`, `/reports/by-vendor`, `/reports/by-tenant`, `/reports/unit-economics` (read).
- `GET /export.csv` (read): formato apto para contador.

### 3.4 Pantallas (admin, sección "Contabilidad")
Resumen · Movimientos (tabla con filtros y alta manual) · Categorías · Proveedores · Recurrentes · Períodos · Reportes. Uso obligatorio de `ConfirmModal` para anular o cerrar períodos y de `NumberField` para montos.

## 4. Fase 2: Ingresos automáticos y capa de proveedores de pago

### 4.1 Abstracción
```
interface PaymentProvider {
  key: 'mercadopago' | 'paddle' | 'stripe' | 'paypal' | ...
  currencies: string[]
  createCheckout(order): { url, externalRef }
  verifyWebhook(req): ParsedEvent
  getPayment(ref): NormalizedPayment   // monto, moneda, comisión, neto, estado, impuestos
  refund(ref, amount?): ...
}
```
- `mercadopago.service.ts` se adapta a esta interfaz sin cambiar el comportamiento actual.
- Registro de proveedores por país/moneda: Colombia → Mercado Pago (COP). Resto → proveedor configurado (MoR, Stripe o PayPal), desactivado hasta elegirlo.
- Precios de planes y paquetes por moneda (tabla `price_points` por plan/paquete y moneda) con respaldo de conversión desde USD.

### 4.2 Evento de pago → movimientos
Al confirmarse un pago (webhook), en la misma transacción que acredita créditos o activa el plan:
1. Movimiento `income` (categoría según compra) con monto bruto, moneda original y `fx_rate`.
2. Movimiento `expense` de comisión (`fee_amount`) con la categoría "comisiones de pasarela".
3. Si el proveedor es MoR: el ingreso se registra con el neto liquidado y el impuesto retenido por el proveedor.
4. Reembolsos y contracargos generan el reverso correspondiente.

Idempotencia por (`external_provider`, `external_ref`). Un job de conciliación compara `credit_purchases` pagadas contra movimientos y reporta diferencias. Backfill de compras históricas con `source = 'system'`.

### 4.3 Implementado (entrega 5)
Cambios respecto a lo planeado arriba:
- `src/payments/`: contrato `PaymentProvider` (`createCheckout`, `getPayment` normalizado) y `PaymentProvidersService` (registro, `forCountry`, bus de eventos). Los flujos de checkout actuales siguen llamando a Mercado Pago directamente; se enrutarán por `forCountry` cuando exista la pasarela internacional. `verifyWebhook` y `refund` se agregan con esa integración. `price_points` queda para entonces.
- El registro contable **no** va en la misma transacción del cobro: `processPayment` y la renovación automática emiten `paymentObserved` y `FinancePaymentsService` registra en segundo plano. Un fallo contable nunca bloquea un cobro; la conciliación diaria (5:00 a. m.) y el botón "Registrar pendientes" completan lo que falte, también el historial (`source = payment_provider`).
- Movimientos por pago: ingreso (`payment:{id}`), comisión (`fee:{id}`), retención de la pasarela (`tax:{id}`, categoría "Retenciones practicadas", anticipo de impuestos), cada reembolso (`refund:{id}:{refundId}`) y contracargo (`chargeback:{id}`), como egresos de "Reembolsos a clientes". Si el mes del pago está cerrado, se registra hoy con `metadata.originalDate`.
- La conciliación informa diferencias de más de 1 peso entre lo cobrado y el monto de la venta; el libro refleja lo cobrado.

## 5. Fase 3: Costos de IA y unit economics

### 5.0 Implementado (entrega 6), con un cambio respecto al plan
- **No se generan movimientos contables por consumo.** El gasto de IA de la empresa es lo que se paga a OpenRouter (recargas prepagadas, categoría "APIs de IA", manual o recurrente). Registrar además el consumo duplicaría el gasto. El consumo se guarda aparte en `usage_costs` para el margen y como control contra lo pagado.
- `src/usage-costs/`: cada llamada de IA con la clave de la plataforma (flujos: conversación, extracción, generación, transcripción; nodo de IA de automatizaciones sin conexión propia) guarda cuenta, modelo, tokens, créditos cobrados y el costo en USD que informa OpenRouter (`usage: { include: true }`). Sin costo informado, se estima con la lista de precios pública de OpenRouter (`cost_estimated = true`). El registro es en segundo plano y nunca afecta la llamada.
- `GET /admin/finance/reports/unit-economics`: por cuenta y por plan, ingresos y costos atribuidos del libro, costo de IA en COP con la TRM del día de cada llamada, créditos consumidos y margen; costo real de IA por 1.000 créditos de IA frente al precio de venta; consumo medido frente a lo pagado a proveedores de IA; desglose por uso y por modelo.
- Pendiente: costos de mensajería (WhatsApp, email, SMS, llamadas). `usage_costs` ya admite otros proveedores y categorías.


- Registro del costo real por consumo (tokens, mensajes, plantillas) a partir de `credit-usage` y `ai`, agregado diariamente por proveedor y por tenant, generando movimientos `expense` agregados (no uno por mensaje).
- Reporte de margen: ingreso por créditos vs. costo real por plan, paquete y tenant.

## 6. Fase 4: Preparación fiscal y exportación

### 6.0 Implementado (entrega 7)
- Cada subcategoría tiene `account_code` (PUC). Configuración contable en `platform_settings` (`finance.accounting`): tipo de comprobante, centro de costo, banco por defecto, cuenta por pasarela (saldo en Mercado Pago), IVA generado y descontable, retenciones por pagar y a favor. Solo `finance.close` la cambia.
- `finance-journal.ts`: libro diario en partida doble desde los movimientos confirmados. Ingreso: débito banco/pasarela (menos retención) y retención a favor; crédito ingreso (sin IVA) e IVA generado. Gasto: débito gasto (sin IVA) e IVA descontable; crédito banco (menos retención) y retención por pagar. Un reverso invierte débitos y créditos. Las retenciones de pasarela no se separan (ya son su propio movimiento).
- `POST /admin/finance/accounting/export`: Excel con hojas Comprobantes, Terceros, Movimientos, Estado de resultados y Advertencias. Se rechaza si falta alguna cuenta o el diario no cuadra. Cada exportación queda en `finance_exports` con una huella del contenido; la vista previa avisa si el rango cambió después de exportarlo y si tenía meses abiertos.
- `GET /admin/finance/reports/pnl`: estado de resultados por categoría y mes, comparado con el período anterior de igual duración.
- No se integró la API de Siigo o Alegra: ambos importan comprobantes desde su propia plantilla de Excel, y la hoja Comprobantes trae los campos que piden (tipo y número de comprobante, fecha, cuenta, tercero, centro de costo, débito, crédito).


- Campos fiscales (`tax_id`, `document_type`, impuestos, retenciones) ya incluidos desde la fase 1.
- Exportación CSV/Excel y adaptador para Siigo/Alegra. Sin factura electrónica propia en esta etapa.
- Validación del contador antes de activar reglas de IVA, retención y exportación de servicios.

## 7. Orden de implementación y entregables

| # | Entrega | Depende de |
|---|---|---|
| 0a | Roles de plataforma + guard de permisos + migración de `isSuperAdmin` | |
| 0b | Rol `support` (enum, `CHECK`, cuota, permisos, asignación por plataforma) | 0a |
| 0c | Auditoría centralizada + autoría en mensajes y conversaciones + vistas | 0b |
| 1 | Libro de movimientos, categorías, proveedores, recurrentes, períodos, pantallas base | 0a |
| 2 | Capa de proveedores, ingresos automáticos de Mercado Pago, conciliación, backfill | 1 |
| 3 | Costos de IA y unit economics | 1, 2 |
| 4 | Reportes avanzados, exportación contable | 1 |

Cada entrega incluye migración reversible, pruebas (unitarias e integración, siguiendo los `*.integration.spec.ts` existentes) y se despliega de forma independiente.

## 8. Riesgos y notas
- `support` es un rol de alto privilegio sin cuota: exige 2FA para cuentas de plataforma y revisión periódica de asignaciones (pendiente de definir).
- La auditoría de lecturas aumenta el volumen de logs; se aplica solo a datos personales y a `support`.
- Cambios de moneda base futuros son posibles porque se guardan el monto original y la tasa de cada movimiento.
- Las reglas tributarias (IVA, retenciones, ICA) deben confirmarse con un contador antes de cualquier cálculo automático.
- Confirmar si en producción `synchronize` está desactivado y todas las migraciones se ejecutan con `run-migration.ts`.

## 9. Preguntas abiertas
1. ¿Se exige 2FA para usuarios de plataforma con rol `platform_owner`, `finance` y `support`?
2. ¿Qué Merchant of Record, Stripe o PayPal se evalúa primero? (No bloquea las fases 0 y 1.)
3. ¿Los movimientos manuales en moneda distinta de COP usan la tasa del día de forma automática, o se permite ingresarla a mano?
