import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, ExternalLink, Loader2, Rocket, type LucideIcon } from "lucide-react";
import { HEADER_BG } from "@/lib/backgrounds";
import { primaryButton, secondaryButton } from "@/components/form-ui";

export interface WizardStep {
  title: string;
  desc: string;
  Icon?: LucideIcon;
}

/** Encabezado y lista de pasos comunes a todos los asistentes de creación. */
export function WizardShell({ slug, steps, current, children }: { slug: string; steps: WizardStep[]; current: number; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-5 pt-3 pb-3 shrink-0 rounded-b-2xl" style={{ backgroundImage: HEADER_BG, backgroundSize: "cover", backgroundPosition: "center" }}>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(`/${slug}/comunicaciones/canales`)} aria-label="Volver a canales" className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-white">Nuevo canal</h1>
            <p className="text-brand-300 mt-0.5 text-sm">Conecta un canal de comunicación</p>
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-8">
        <div className="max-w-4xl mx-auto flex gap-10">
          <div className="w-56 shrink-0 space-y-6">
            {steps.map((s, i) => {
              const n = i + 1;
              return (
                <div key={s.title} className="flex items-start gap-3">
                  <div className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${current > n ? "bg-green-500 text-white" : current === n ? "bg-brand-600 text-white" : "bg-gray-200 text-muted-foreground"}`}>
                    {current > n ? <Check className="h-3.5 w-3.5" /> : n}
                  </div>
                  <div>
                    <p className={`flex items-center gap-1.5 text-sm font-medium ${current === n ? "text-brand-700 dark:text-brand-300" : current > n ? "text-foreground" : "text-muted-foreground"}`}>
                      {s.Icon && <s.Icon className="h-3.5 w-3.5" />}
                      {s.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{s.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex-1 max-w-xl">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Último paso: el canal quedó creado, con lo que se puede hacer a continuación. */
export function WizardDone({
  slug,
  inboxId,
  name,
  message,
  action = "Ir al canal",
  nextSteps = [],
}: {
  slug: string;
  inboxId: string;
  name: string;
  message?: string;
  action?: string;
  nextSteps?: Array<{ Icon: LucideIcon; title: string; text: string; href?: string; hrefLabel?: string }>;
}) {
  const navigate = useNavigate();
  return (
    <div className="py-6">
      <div className="text-center">
        <div className="h-16 w-16 rounded-full bg-green-100 dark:bg-green-500/15 flex items-center justify-center mx-auto mb-4">
          <Rocket className="h-8 w-8 text-green-600 dark:text-green-400" />
        </div>
        <h2 className="text-lg font-semibold text-foreground mb-2">Canal creado</h2>
        <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
          Tu canal <strong>{name}</strong> está listo. {message}
        </p>
      </div>
      {nextSteps.length > 0 && (
        <div className="rounded-xl border border-border p-4 mb-6 text-left">
          <p className="text-xs font-semibold text-foreground mb-3">Qué puedes hacer ahora</p>
          <ul className="space-y-3">
            {nextSteps.map(({ Icon, title, text, href, hrefLabel }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="h-8 w-8 rounded-lg bg-brand-50 dark:bg-brand-500/15 flex items-center justify-center shrink-0">
                  <Icon className="h-4 w-4 text-brand-600 dark:text-brand-300" />
                </span>
                <span>
                  <span className="block text-sm font-medium text-foreground">{title}</span>
                  <span className="block text-xs text-muted-foreground">{text}</span>
                  {href && (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-300 hover:underline">
                      {hrefLabel ?? "Abrir"} <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="text-center">
        <button onClick={() => navigate(`/${slug}/comunicaciones/canales/${inboxId}`)} className="px-5 py-2.5 text-sm rounded-lg bg-brand-800 hover:bg-brand-700 text-white font-medium">
          {action}
        </button>
      </div>
    </div>
  );
}

/** Botones Atrás / acción principal de un paso. */
export function WizardActions({ onBack, onNext, nextLabel, nextDisabled, busy, busyLabel = "Creando..." }: { onBack: () => void; onNext: () => void; nextLabel: string; nextDisabled?: boolean; busy?: boolean; busyLabel?: string }) {
  return (
    <div className="flex gap-3 pt-2">
      <button type="button" onClick={onBack} className={secondaryButton}>
        <ArrowLeft className="h-3.5 w-3.5" /> Atrás
      </button>
      <button type="button" onClick={onNext} disabled={nextDisabled || busy} className={primaryButton}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />}
        {busy ? busyLabel : nextLabel}
      </button>
    </div>
  );
}
