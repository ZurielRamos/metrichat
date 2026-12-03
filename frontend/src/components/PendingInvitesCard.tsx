import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

const ROLE_LABEL: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  viewer: "Visualizador",
};

/** Sobre animado: aro que late, sobre que "respira" y solapa que se abre. */
function InviteEnvelope() {
  return (
    <div className="relative h-11 w-11 shrink-0">
      {/* Ondas que se expanden */}
      {[0, 1].map((i) => (
        <motion.span
          key={i}
          aria-hidden
          className="absolute inset-0 rounded-xl bg-brand-800/20"
          initial={{ scale: 1, opacity: 0.5 }}
          animate={{ scale: 1.7, opacity: 0 }}
          transition={{ duration: 2.2, repeat: Infinity, delay: i * 1.1, ease: "easeOut" }}
        />
      ))}
      <motion.div
        className="relative flex h-full w-full items-center justify-center rounded-xl bg-brand-800 shadow-md shadow-brand-800/30"
        animate={{ y: [0, -3, 0], rotate: [0, -4, 4, 0] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="6" width="18" height="13" rx="2.5" />
          {/* Solapa: se abre y se cierra */}
          <motion.path
            d="M3.5 7.5 12 13l8.5-5.5"
            style={{ transformOrigin: "12px 7px" }}
            animate={{ scaleY: [1, 0.55, 1] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>
      </motion.div>
      {/* Punto de aviso */}
      <motion.span
        aria-hidden
        className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-card bg-emerald-400"
        animate={{ scale: [1, 1.25, 1] }}
        transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

export default function PendingInvitesCard() {
  const { user, acceptInvite, declineInvite } = useAuth();
  const [busy, setBusy] = useState<{ id: string; action: "accept" | "decline" } | null>(null);
  const invites = user?.pendingInvites ?? [];

  async function run(tenantId: string, action: "accept" | "decline") {
    setBusy({ id: tenantId, action });
    try {
      if (action === "accept") await acceptInvite(tenantId);
      else await declineInvite(tenantId);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed top-4 right-4 z-[100] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3">
      <AnimatePresence initial={false}>
        {invites.map((invite) => {
          const working = busy?.id === invite.tenantId;
          return (
            <motion.div
              key={invite.tenantId}
              layout
              initial={{ opacity: 0, x: 48, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.97, transition: { duration: 0.18, ease: "easeIn" } }}
              transition={{ type: "spring", stiffness: 380, damping: 30, mass: 0.8 }}
              role="alert"
              className="overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl"
            >
              <div className="h-1 bg-gradient-to-r from-brand-800 to-brand-500" />
              <div className="flex items-start gap-3.5 p-4">
                <InviteEnvelope />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">Tienes una invitación</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Te invitaron a unirte a{" "}
                    <strong className="font-semibold text-brand-800 dark:text-brand-300">{invite.tenant.name}</strong>{" "}
                    como{" "}
                    <span className="inline-block rounded-md bg-brand-50 px-1.5 py-px text-[11px] font-medium text-brand-800 dark:bg-brand-800/30 dark:text-brand-200">
                      {ROLE_LABEL[invite.role] ?? "Agente"}
                    </span>
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      onClick={() => run(invite.tenantId, "accept")}
                      disabled={working}
                      className="flex items-center gap-1.5 rounded-lg bg-brand-800 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
                    >
                      {working && busy?.action === "accept" ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Aceptar
                    </button>
                    <button
                      onClick={() => run(invite.tenantId, "decline")}
                      disabled={working}
                      className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
                    >
                      {working && busy?.action === "decline" ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <X className="h-3 w-3" />
                      )}
                      Rechazar
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
