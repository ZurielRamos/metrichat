import {
  ArrowRight,
  Check,
  CircleHelp,
  Clock,
  Coins,
  Layers,
  LogIn,
  MessageSquare,
  Phone,
  Plug,
  QrCode,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";
import { primaryButton } from "@/components/form-ui";
import type { ConnectionMode } from "../../whatsapp/useWhatsAppSignup";
import { Callout } from "../guide";

interface Option {
  mode: ConnectionMode;
  Icon: LucideIcon;
  title: string;
  description: string;
  idealFor: string;
  needs: Array<{ Icon: LucideIcon; text: string }>;
}

const OPTIONS: Option[] = [
  {
    mode: "api",
    Icon: Plug,
    title: "Número nuevo (solo API)",
    description: "Una línea que se usará únicamente desde esta plataforma.",
    idealFor: "Tienes un número nuevo, o uno que no está en ninguna app de WhatsApp.",
    needs: [
      { Icon: Phone, text: "Un número que no esté activo en WhatsApp ni en la app WhatsApp Business. Si lo está, Meta lo rechaza." },
      { Icon: MessageSquare, text: "Poder recibir el código de verificación por SMS o por llamada." },
      { Icon: LogIn, text: "Tu cuenta de Facebook o de Meta Business Suite, para autorizar la conexión." },
    ],
  },
  {
    mode: "coexistence",
    Icon: Smartphone,
    title: "Número de la app WhatsApp Business",
    description: "Conecta el número que ya usas en la app y sigue usándola en tu celular a la vez.",
    idealFor: "Ya atiendes a tus clientes con la app WhatsApp Business y no quieres perder el número ni tus chats.",
    needs: [
      { Icon: Smartphone, text: "La app WhatsApp Business en la versión 2.24.17 o superior." },
      { Icon: QrCode, text: "El celular a la mano: escanearás un código QR dentro de la app." },
      { Icon: LogIn, text: "Tu cuenta de Facebook o de Meta Business Suite, para autorizar la conexión." },
    ],
  },
];

/** Qué cambia al conectar un número que ya está en la app (según la documentación de Meta). */
const COEXISTENCE_CHANGES: Array<{ Icon: LucideIcon; text: string }> = [
  { Icon: Users, text: "Los chats de grupo no se sincronizan ni se pueden atender desde la plataforma." },
  { Icon: Clock, text: "Los mensajes temporales, los de «ver una vez» y la ubicación en tiempo real se desactivan en los chats individuales." },
  { Icon: Layers, text: "Las listas de difusión se desactivan: las que ya tienes quedan solo de lectura." },
  { Icon: Phone, text: "Las llamadas de voz y video siguen en la app. No están disponibles desde la plataforma." },
  { Icon: Smartphone, text: "Los dispositivos vinculados se desvinculan al conectar. Podrás volver a vincularlos, salvo WhatsApp para Windows y para WearOS, que no son compatibles." },
  { Icon: MessageSquare, text: "Puedes compartir hasta 6 meses de chats individuales. Tú decides si lo compartes, desde la app." },
  { Icon: Coins, text: "Los mensajes que envías desde la app siguen siendo gratis. Los que envías desde la plataforma se cobran según la tarifa de Meta." },
];

export function ConnectionChoice({ value, onChange, onNext }: { value: ConnectionMode | null; onChange: (m: ConnectionMode) => void; onNext: () => void }) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">¿Qué número vas a conectar?</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Meta trata distinto un número nuevo y uno que ya está en la app WhatsApp Business. Elige el que corresponde a tu caso para que el proceso salga bien a la primera.
        </p>
      </div>

      <div role="radiogroup" aria-label="Tipo de número" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {OPTIONS.map(({ mode, Icon, title, description, idealFor, needs }) => {
          const selected = value === mode;
          return (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(mode)}
              className={`flex flex-col rounded-xl border-2 p-4 text-left transition-all ${
                selected ? "border-brand-500 bg-brand-50/60 dark:bg-brand-500/10 shadow-sm" : "border-border hover:border-brand-300 hover:shadow-md"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="h-10 w-10 rounded-lg bg-green-50 dark:bg-green-500/15 flex items-center justify-center shrink-0">
                  <Icon className="h-5 w-5 text-green-600" />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-foreground">{title}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{description}</span>
                </span>
                <span className={`h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${selected ? "border-brand-600 bg-brand-600" : "border-border"}`}>
                  {selected && <Check className="h-3 w-3 text-white" />}
                </span>
              </div>
              <span className="mt-3 block text-[11px] font-semibold text-foreground">Ideal si</span>
              <span className="block text-xs text-muted-foreground">{idealFor}</span>
              <span className="mt-3 block text-[11px] font-semibold text-foreground">Necesitas</span>
              <span className="mt-1 block space-y-1.5">
                {needs.map(({ Icon: NeedIcon, text }) => (
                  <span key={text} className="flex items-start gap-2 text-xs text-muted-foreground">
                    <NeedIcon className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
                    <span>{text}</span>
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {value === null && (
        <Callout title="¿No sabes cuál elegir?">
          <p>Si hoy abres ese número en la app WhatsApp Business de tu celular y quieres seguir haciéndolo, elige «Número de la app WhatsApp Business». Si es una línea nueva que solo usará esta plataforma, elige «Número nuevo».</p>
        </Callout>
      )}

      {value === "api" && (
        <Callout tone="warn" title="Ese número ya no se podrá usar en la app">
          <p>Mientras esté conectado a la API, no podrás abrirlo en la app de WhatsApp ni en WhatsApp Business. Toda la atención se hace desde esta plataforma.</p>
          <p>Si el número ya está en la app y quieres conservarla, elige la otra opción.</p>
        </Callout>
      )}

      {value === "coexistence" && (
        <div className="rounded-2xl border border-border p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground mb-3">
            <CircleHelp className="h-3.5 w-3.5 text-muted-foreground" />
            Qué cambia al conectar el número de tu app
          </p>
          <ul className="space-y-2.5">
            {COEXISTENCE_CHANGES.map(({ Icon, text }) => (
              <li key={text} className="flex items-start gap-2.5">
                <span className="h-6 w-6 rounded-md bg-amber-50 dark:bg-amber-500/15 flex items-center justify-center shrink-0">
                  <Icon className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                </span>
                <span className="text-xs text-muted-foreground pt-1">{text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" onClick={onNext} disabled={!value} className={primaryButton}>
        <ArrowRight className="h-3.5 w-3.5" /> Continuar
      </button>
    </div>
  );
}
