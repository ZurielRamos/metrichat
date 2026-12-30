# Registro con prueba gratis

Cualquier persona puede crear su cuenta en el sitio web, `https://www.metri.chat/registro` (repo `metrichat_web`),
y probar la plataforma sin tarjeta, con topes de consumo. El formulario vive en el sitio y llama a la API de la app
(`https://crm.metri.chat/api/signup/*`, CORS abierto). Este documento explica cómo funciona, cómo operarlo y qué
revisar antes de abrirlo al público.
## Recorrido de la persona
Todo ocurre en `www.metri.chat/registro`:
1. **Tu cuenta**: nombre, correo y contraseña (`POST /signup/start`) o "Registrarme con Google" (`POST /signup/google`).
   Se envía un código de 6 dígitos al correo. Hasta verificarlo no existe ningún usuario ni cuenta: solo una fila en
   `signup_requests`.
2. **Verificar correo**: escribe o pega el código (`POST /signup/verify`). Se crea el usuario y la API devuelve su sesión.
3. **Tu empresa**: tres pantallas: nombre de la empresa (y sitio web, opcional), tamaño del equipo y rol, y su WhatsApp
   (`POST /signup/onboarding` con la sesión). Se crea la cuenta (con ese nombre y una dirección `/<slug>`), la persona
   queda como propietaria y se le abonan los créditos de la prueba.
4. **Entrada a la app**: el sitio lleva a `https://crm.metri.chat/login/continue#token=...&to=/<slug>`. La app guarda
   la sesión, borra el token de la barra de direcciones y abre la cuenta. El token va en el fragmento (`#`), que el
   navegador no envía al servidor ni en el `Referer`.
En la app, `/register` redirige al sitio (variable `VITE_SIGNUP_URL`, por defecto `https://www.metri.chat/registro`).
Quien abandona después de verificar el correo termina el paso 3 en la app: al iniciar sesión va a `/onboarding`
(`users.needs_onboarding`).
Para "Registrarme con Google", `https://www.metri.chat` debe estar en los "Orígenes de JavaScript autorizados" del
cliente OAuth de Google de la app.
## Qué limita la prueba

| Control | Valor por defecto | Variable |
|---|---|---|
| Créditos de regalo, una sola vez, sin renovación | 300 | `TRIAL_CREDITS` |
| Días de prueba, desde que conecta su primer canal | 7 | `TRIAL_DAYS` |
| Plazo para conectar el primer canal | 14 días | `TRIAL_CONNECT_WINDOW_DAYS` |
| Usuarios (los que ya tenía la cuenta se conservan) | 1 | `TRIAL_MAX_AGENTS` |
| Destinatarios por campaña | 10 | `TRIAL_MAX_CAMPAIGN_RECIPIENTS` |
| Canales de campaña bloqueados | `sms`, `llamada` | `TRIAL_BLOCKED_CHANNELS` |
| Registros por red y por día | 8 | `SIGNUP_MAX_PER_IP_DAY` |

Además: correos temporales rechazados, un WhatsApp = una sola prueba, código de correo con 5 intentos,
máximo 5 reenvíos, un correo por minuto, y un campo trampa para bots.

El **tope real de gasto son los créditos**: todas las acciones que cuestan dinero los consumen. Antes de abrir el
registro, calcula cuánto cuesta internamente `TRIAL_CREDITS` con los valores de `credit_costs`.

## Cuando vence la prueba

- La cuenta pasa a `plan_status = 'expired'` y queda **solo lectura**: `TenantAccessGuard` rechaza con 403
  `TRIAL_EXPIRED` cualquier POST/PUT/PATCH/DELETE. Puede ver sus datos.
- El bloqueo se evalúa por fecha (`trial_ends_at`), no depende del cron. El cron horario (`trial-maintenance`)
  marca la cuenta como vencida y vence los créditos que sobraban.
- Las acciones que no pasan por la API (bots y webhooks entrantes) siguen hasta que el cron ponga el saldo en 0:
  como máximo una hora y nunca más que el saldo restante.

## Operación (superadmin)

```
POST /api/tenants/:tenantId/trial/extend   { "days": 7, "credits": 100 }   # regala tiempo y créditos, también si ya venció
POST /api/tenants/:tenantId/trial/convert                                  # contrató un plan: levanta los límites
GET  /api/tenants/:tenantId/trial                                          # estado (lo usa el aviso de la app)
```

Todo lo que la persona respondió en el asistente queda en la tabla `tenant_trials` (empresa, tamaño del equipo,
rol, sitio web, WhatsApp y origen `utm_*`) para el seguimiento comercial.

## Antes de desplegar

- **La base se sincroniza sola (`synchronize: true`).** Al arrancar la versión nueva se crean las tablas
  `signup_requests` y `tenant_trials` y las columnas `tenants.plan_status` (por defecto `'active'`),
  `tenants.trial_ends_at` y `users.needs_onboarding` (por defecto `false`). Son cambios que solo agregan, y las
  cuentas y usuarios existentes quedan como cuentas normales. Aun así, **haz una copia de seguridad** y, si puedes,
  pruébalo primero contra una copia.
- El correo sale por SMTP (`SMTP_*`), igual que las invitaciones. Sin SMTP configurado el registro responde que
  no pudo enviar el correo.
- El registro con Google usa el mismo `GOOGLE_CLIENT_ID` que el login.
- Opcional en el frontend: `VITE_SALES_WHATSAPP` (por defecto `573203191584`) para los botones "Elegir un plan".

## Pendiente (no incluido)

- Verificar el WhatsApp con un código (hoy se guarda sin verificar).
- Avisos por correo cuando la prueba esté por terminar o haya terminado.
- Pantalla de administración para extender o convertir (hoy son endpoints).
- Días extra por activarse (conectar un canal, invitar a alguien).
- Cobro: convertir una prueba en un plan se hace a mano con `convert` más una recarga.
