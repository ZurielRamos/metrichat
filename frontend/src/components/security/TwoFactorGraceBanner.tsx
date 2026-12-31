import { useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { TWO_FACTOR_SETUP_PATH, useAuth } from "@/context/AuthContext";

/**
 * Aviso en todas las pantallas mientras corre el plazo para configurar la verificación en dos pasos.
 * En los últimos 2 días pasa a rojo. No se puede cerrar: desaparece al configurarla.
 */
export function TwoFactorGraceBanner() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const until = user?.twoFactor?.graceUntil;
  if (!until) return null;

  const ms = new Date(until).getTime() - Date.now();
  if (ms <= 0) return null;
  const days = Math.ceil(ms / 86_400_000);
  const urgent = days <= 2;
  const date = new Date(until).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm ${urgent ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"}`}
    >
      <p className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          <strong>Configura la verificación en dos pasos.</strong>{" "}
          {days === 1 ? "Queda menos de un día" : `Quedan ${days} días`} (hasta el {date}). Después no podrás entrar al panel sin ella. Mientras tanto, las acciones críticas y el acceso a las cuentas de clientes están bloqueados.
        </span>
      </p>
      <button
        type="button"
        onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}
        className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold ${urgent ? "bg-white text-red-700 hover:bg-red-50" : "bg-amber-600 text-white hover:bg-amber-700"}`}
      >
        Configurar ahora
      </button>
    </div>
  );
}
