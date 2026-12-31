import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Coins, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { NumberField } from "@/components/ui/number-field";
import { adminCreditConfig, adminGrantCredits, formatCredits, getCredits, type BalanceDetail, type CreditType } from "@/services/credits";

const fieldClass =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Créditos de una cuenta por concepto (en el orden en que se gastan) y entrega manual de créditos. */
export function CreditsCard({ tenantId, onChanged, version = 0 }: { tenantId: string; onChanged?: () => void; version?: number }) {
  const [balance, setBalance] = useState<BalanceDetail | null>(null);
  const [types, setTypes] = useState<CreditType[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typeKey, setTypeKey] = useState("gift");
  const [amount, setAmount] = useState<number | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [description, setDescription] = useState("");

  const load = useCallback(async () => {
    try {
      setBalance((await getCredits(tenantId)).balance);
    } catch {
      setBalance(null);
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function openGrant() {
    try {
      const c = await adminCreditConfig();
      const options = c.types.filter((t) => !t.renewsMonthly && t.isActive);
      setTypes(options);
      setTypeKey(options.find((t) => t.key === "gift")?.key ?? options[0]?.key ?? "");
      setAmount(null);
      setDays(null);
      setDescription("");
      setOpen(true);
    } catch {
      /* el interceptor ya avisó */
    }
  }

  async function grant() {
    if (!amount) return;
    setBusy(true);
    try {
      setBalance(await adminGrantCredits(tenantId, { typeKey, amount, expiresInDays: days, description: description.trim() || undefined }));
      toast.success(`${formatCredits(amount)} créditos entregados`);
      setOpen(false);
      onChanged?.();
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setBusy(false);
    }
  }

  const selected = types.find((t) => t.key === typeKey);

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Coins className="h-4 w-4 text-muted-foreground" /> Créditos por concepto
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">En el orden en que se gastan.</p>
        </div>
        <button type="button" onClick={openGrant} className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700">
          Dar créditos
        </button>
      </div>
      {balance && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {balance.byType.length === 0 && <p className="text-sm text-muted-foreground">Sin créditos.</p>}
          {balance.byType.map((t, i) => (
            <div key={t.key} className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[9px] font-bold text-white">{i + 1}</span>
                {t.name}
              </p>
              <p className="mt-1 text-lg font-bold text-foreground">{formatCredits(t.amount)}</p>
              <p className="text-[11px] text-muted-foreground">
                {t.renewsMonthly ? "Se reemplazan cada mes" : t.expiresWithPlan ? "Vencen con la prueba o el plan" : "Se mantienen entre meses"}
                {t.nextExpiry ? ` · vence ${fmtDate(t.nextExpiry)}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm" onClick={() => !busy && setOpen(false)}>
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                void grant();
              }}
              className="w-full max-w-md rounded-3xl bg-card shadow-2xl border border-border"
            >
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h3 className="text-lg font-extrabold text-foreground tracking-tight">Dar créditos</h3>
                <button type="button" onClick={() => setOpen(false)} className="text-muted-foreground" aria-label="Cerrar">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4 p-6">
                <div>
                  <label htmlFor="grant-type" className="block text-sm font-medium text-foreground mb-1.5">Concepto</label>
                  <select id="grant-type" value={typeKey} onChange={(e) => setTypeKey(e.target.value)} className={fieldClass}>
                    {types.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {selected && <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>}
                </div>
                <div>
                  <label htmlFor="grant-amount" className="block text-sm font-medium text-foreground mb-1.5">Créditos</label>
                  <NumberField id="grant-amount" decimals={0} min={1} value={amount} onChange={setAmount} className={fieldClass} />
                </div>
                <div>
                  <label htmlFor="grant-days" className="block text-sm font-medium text-foreground mb-1.5">Vencen en (días, opcional)</label>
                  <NumberField
                    id="grant-days"
                    decimals={0}
                    min={1}
                    max={3650}
                    value={days}
                    onChange={setDays}
                    placeholder={selected?.validityDays ? `${selected.validityDays} (vigencia del concepto)` : "Sin vencimiento"}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label htmlFor="grant-desc" className="block text-sm font-medium text-foreground mb-1.5">Motivo (opcional)</label>
                  <input id="grant-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="Compensación por falla del 30 de diciembre" className={fieldClass} />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
                <button type="button" onClick={() => setOpen(false)} className="rounded-full px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted">
                  Cancelar
                </button>
                <button type="submit" disabled={!amount || !typeKey || busy} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Dar créditos
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
