import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/services/api";

/**
 * Cómo se conecta el número:
 * - `api`: número nuevo, que solo se usará desde esta plataforma (Cloud API).
 * - `coexistence`: número que ya está en la app WhatsApp Business y se sigue usando en ella.
 */
export type ConnectionMode = "api" | "coexistence";

interface WaConfig {
  appId?: string;
  configId?: string;
  featureType?: string | null;
  coexistenceFeatureType?: string | null;
}

/** Versión de Embedded Signup. v2 y v3 quedaron deprecadas el 15 de octubre de 2026. */
const EMBEDDED_SIGNUP_VERSION = "v4";
/** Versión de Graph API para el SDK de JavaScript (Embedded Signup no usa los métodos del SDK). */
const SDK_GRAPH_VERSION = "v27.0";
const COEXISTENCE_FEATURE = "whatsapp_business_app_onboarding";

interface SessionEvent {
  event: string;
  errorMessage?: string;
  errorId?: string;
  phoneNumberId?: string;
  wabaId?: string;
}

/**
 * `phoneNumberId` y `wabaId` son los que Meta informa al terminar. El servidor solo los usa
 * si coinciden con lo que Meta confirma para el token, y si faltan toma el primer número.
 */
export type SignupResult =
  | { ok: true; code: string; phoneNumberId?: string; wabaId?: string }
  | { ok: false; message: string };

const isFinishEvent = (e: SessionEvent | null) => !!e && e.event.startsWith("FINISH");

/** El evento de fin y la respuesta del login llegan por caminos distintos: se da un margen corto al evento. */
async function waitForFinish(read: () => SessionEvent | null): Promise<SessionEvent | null> {
  for (let i = 0; i < 10 && !isFinishEvent(read()); i++) await new Promise((r) => setTimeout(r, 100));
  return read();
}

/**
 * `extras` del Embedded Signup según el tipo de número. En v4, Meta pide primero el número y
 * entra sola al flujo de coexistencia si ya está en la app WhatsApp Business, pero solo cuando
 * se habilita con `featureType`. Para un número nuevo no se envía, así Meta lo trata como API.
 */
function signupExtras(mode: ConnectionMode, cfg: WaConfig): Record<string, unknown> {
  const coexistence = cfg.coexistenceFeatureType || COEXISTENCE_FEATURE;
  const extras: Record<string, unknown> = { version: EMBEDDED_SIGNUP_VERSION };
  if (mode === "coexistence") extras.featureType = coexistence;
  else if (cfg.featureType && cfg.featureType !== coexistence) extras.featureType = cfg.featureType;
  return extras;
}

/**
 * Abre el Embedded Signup de Meta y devuelve el código que el servidor canjea por el token.
 * `launch` debe llamarse directamente desde un clic: el navegador bloquea la ventana de Meta
 * si se abre después de una espera.
 */
export function useWhatsAppSignup() {
  const [config, setConfig] = useState<WaConfig | null>(null);
  const [configError, setConfigError] = useState(false);
  const lastEvent = useRef<SessionEvent | null>(null);

  useEffect(() => {
    api.get<WaConfig>("/chats/whatsapp/config")
      .then(({ data }) => setConfig(data))
      .catch(() => setConfigError(true));
  }, []);

  // Eventos de sesión de Embedded Signup: dicen si la persona canceló o si Meta reportó un error.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith("facebook.com")) return;
      try {
        const data = JSON.parse(event.data);
        if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
        lastEvent.current = {
          event: String(data.event ?? ""),
          errorMessage: data.data?.error_message,
          errorId: data.data?.error_id,
          phoneNumberId: data.data?.phone_number_id,
          // v4 informa `waba_id`; v5 lo reemplaza por `messaging_account_ids`.
          wabaId: data.data?.waba_id ?? data.data?.messaging_account_ids?.[0],
        };
      } catch {
        /* mensajes de Facebook que no son de Embedded Signup */
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const configured = !!config?.appId && !!config?.configId;

  const launch = useCallback(
    (mode: ConnectionMode): Promise<SignupResult> =>
      new Promise((resolve) => {
        if (!config) return resolve({ ok: false, message: "La configuración de Meta aún no se ha cargado. Espera un momento e inténtalo de nuevo." });
        if (!config.appId || !config.configId) {
          return resolve({ ok: false, message: "La integración con Meta no está configurada en el servidor. Pide a un administrador que revise la configuración." });
        }
        // El SDK de Facebook lo carga index.html.
        const FB = (window as any).FB;
        if (!FB) return resolve({ ok: false, message: "No se cargó el SDK de Facebook. Desactiva el bloqueador de anuncios o recarga la página." });

        lastEvent.current = null;
        FB.init({ appId: config.appId, autoLogAppEvents: true, xfbml: true, version: SDK_GRAPH_VERSION });
        FB.login(
          (response: any) => {
            const code = response?.authResponse?.code;
            if (code) {
              waitForFinish(() => lastEvent.current).then((finish) =>
                resolve({
                  ok: true,
                  code,
                  phoneNumberId: isFinishEvent(finish) ? finish?.phoneNumberId : undefined,
                  wabaId: isFinishEvent(finish) ? finish?.wabaId : undefined,
                }),
              );
              return;
            }
            // El evento de sesión puede llegar un instante después del cierre de la ventana.
            setTimeout(() => {
              const session = lastEvent.current;
              if (session?.event === "ERROR") {
                const detail = session.errorMessage ? `: ${session.errorMessage}` : "";
                const id = session.errorId ? ` (código ${session.errorId})` : "";
                resolve({ ok: false, message: `Meta reportó un problema${detail}${id}.` });
              } else {
                resolve({ ok: false, message: "Cerraste la ventana de Meta antes de terminar. Puedes intentarlo de nuevo cuando quieras." });
              }
            }, 300);
          },
          {
            config_id: config.configId,
            response_type: "code",
            override_default_response_type: true,
            extras: signupExtras(mode, config),
          },
        );
      }),
    [config],
  );

  return { configured, configError, ready: config !== null, launch };
}
