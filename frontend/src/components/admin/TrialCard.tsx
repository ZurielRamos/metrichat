import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, Gift, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/services/api";
import { ConfirmModal } from "@/components/ConfirmModal";

/** Respuesta de GET /tenants/:id/trial. */
interface TrialStatus {
  isTrial: boolean;
  planStatus: "trial" | "expired" | "active";
  clock: "waiting_channel" | "running" | "ended" | null;
  endsAt: string | null;
  daysLeft: number;
  creditsAvailable: number;
  creditsGranted: number;
  limits: { maxAgents: number };
}

const STATE: Record<string, { label: string; className: string }> = {
  running: { label: "En prueba", className: "bg-amber-50 text-amber-700 border-amber-200" },
  waiting_channel: { label: "Esperando que conecte un canal", className: "bg-sky-50 text-sky-700 border-sky-200" },
  ended: { label: "Vencida (solo lectura)", className: "bg-red-50 text-red-700 border-red-200" },
};

function errorText(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  return (Array.isArray(msg) ? msg[0] : msg) || fallback;
}

const fieldClass =
  "w-full px-3 py-2.5 rounded-lg border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";

/**
 * Prueba gratis de una cuenta en el panel de superadmin: estado, días y créditos, y las acciones
 * iniciar, extender (días y créditos extra) y pasar a plan pagado.
 */
export function TrialCard({ tenantId, onChanged }: { tenantId: string; onChanged?: () => void }) {
  const [status, setStatus] = useState<TrialStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"start" | "convert" | null>(null);
  const [showExtend, setShowExtend] = useState(false);
  const [days, setDays] = useState(7);
  const [credits, setCredits] = useState(0);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<TrialStatus>(`/tenants/${tenantId}/trial`);
      setStatus(data);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(path: string, body: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      const { data } = await api.post<TrialStatus>(`/tenants/${tenantId}/trial/${path}`, body);
      setStatus(data);
      toast.success(ok);
      onChanged?.();
      return true;
    } catch (err) {
      toast.error(errorText(err, "No se pudo completar la acción"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const validExtend =
    Number.isInteger(days) && days >= 0 && days <= 60 && Number.isInteger(credits) && credits >= 0 && days + credits > 0 &&
    !(status?.clock === "ended" && days === 0);
  const state = status?.isTrial ? STATE[status.clock ?? "running"] : null;
  const endsAt = status?.endsAt ? new Date(status.endsAt).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Gift className="h-4 w-4 text-muted-foreground" />
            Prueba gratis
          </h3>
          {loading ? (
            <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando...
            </p>
          ) : status?.isTrial ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {state && <span className={`rounded-full border px-2 py-0.5 font-medium ${state.className}`}>{state.label}</span>}
              {status.clock === "running" && (
                <span>
                  {status.daysLeft} {status.daysLeft === 1 ? "día" : "días"} restantes · vence el {endsAt}
                </span>
              )}
              {status.clock === "waiting_channel" && endsAt && <span>Plazo para conectar hasta el {endsAt}</span>}
              {status.clock === "ended" && endsAt && <span>Venció el {endsAt}</span>}
              <span>· {status.creditsGranted.toLocaleString()} créditos de prueba otorgados</span>
              <span>· máx. {status.limits.maxAgents} {status.limits.maxAgents === 1 ? "usuario" : "usuarios"} nuevos</span>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Cuenta sin prueba gratis: no tiene límites ni vencimiento.</p>
          )}
        </div>

        {!loading && (
          <div className="flex flex-wrap gap-2">
            {status?.isTrial ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDays(7);
                    setCredits(0);
                    setShowExtend(true);
                  }}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  <CalendarClock className="h-3.5 w-3.5" /> Extender o dar créditos
                </button>
                <button
                  type="button"
                  onClick={() => setConfirm("convert")}
                  disabled={busy}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Pasar a plan pagado
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirm("start")}
                disabled={busy}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Iniciar prueba
              </button>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirm === "start"}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (await run("start", {}, "Prueba iniciada")) setConfirm(null);
        }}
        title="Iniciar prueba gratis"
        description="Los 7 días corren desde hoy y la cuenta recibe los créditos de una prueba normal. Sus miembros actuales se conservan, pero no podrá invitar más. Al vencer, la cuenta queda en solo lectura y pierde los créditos que le queden."
        confirmLabel="Iniciar prueba"
        variant="warning"
        loading={busy}
      />
      <ConfirmModal
        open={confirm === "convert"}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (await run("convert", {}, "La cuenta pasó a plan pagado")) setConfirm(null);
        }}
        title="Pasar a plan pagado"
        description="La cuenta sale de la prueba: se quitan el vencimiento y los límites de campañas. Configura su plan de créditos y su límite de usuarios en Configuración."
        confirmLabel="Pasar a plan pagado"
        loading={busy}
      />

      <AnimatePresence>
        {showExtend && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/50 p-4"
            onClick={() => !busy && setShowExtend(false)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!validExtend || busy) return;
                if (await run("extend", { days, credits }, days > 0 ? "Prueba extendida" : "Créditos agregados")) setShowExtend(false);
              }}
              className="w-full max-w-sm rounded-2xl bg-card shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h3 className="text-base font-semibold text-foreground">Extender prueba o dar créditos</h3>
                <button type="button" onClick={() => setShowExtend(false)} className="text-muted-foreground" aria-label="Cerrar">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4 p-6">
                <div>
                  <label htmlFor="trial-days" className="block text-sm font-medium text-foreground mb-1.5">Días adicionales</label>
                  <input id="trial-days" type="number" min={0} max={60} value={days} onChange={(e) => setDays(parseInt(e.target.value) || 0)} className={fieldClass} />
                  <p className="text-xs text-muted-foreground mt-1">
                    De 0 a 60. Se suman a la fecha de fin; si ya venció, cuentan desde hoy y la cuenta se reactiva.
                    Deja 0 para solo dar créditos.
                  </p>
                </div>
                <div>
                  <label htmlFor="trial-credits" className="block text-sm font-medium text-foreground mb-1.5">Créditos de prueba adicionales</label>
                  <input id="trial-credits" type="number" min={0} step={50} value={credits} onChange={(e) => setCredits(parseInt(e.target.value) || 0)} className={fieldClass} />
                  <p className="text-xs text-muted-foreground mt-1">Opcional. Se suman al saldo actual.</p>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
                <button type="button" onClick={() => setShowExtend(false)} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-muted">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!validExtend || busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
