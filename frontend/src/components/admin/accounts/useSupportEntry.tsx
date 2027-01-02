import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ReasonDialog } from "@/components/admin/users/ReasonDialog";
import { PLATFORM_ROLE_PERMISSIONS, canPlatform } from "@/lib/platform";
import { accounts } from "@/services/accounts";
import { apiErrorText } from "@/services/people";

type Target = { id: string; name: string; slug: string; isActive: boolean };

/**
 * «Ir a la cuenta» como soporte (owner y soporte de la plataforma). Pide el motivo, lo registra en
 * la auditoría de la plataforma y en la actividad de la cuenta, y abre la cuenta.
 *
 * - `visible`: el rol de la persona permite entrar a cuentas (si no, no se muestra la opción).
 * - `blockedReason(account)`: por qué no se puede ahora (cuenta inhabilitada, falta la verificación
 *   en dos pasos), o null si se puede.
 */
export function useSupportEntry() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [target, setTarget] = useState<Target | null>(null);

  const roleAllows =
    !!user?.isSuperAdmin || (!!user?.platformRole && PLATFORM_ROLE_PERMISSIONS[user.platformRole]?.includes("tenants.support"));
  const canNow = canPlatform(user, "tenants.support");

  const blockedReason = (a: Pick<Target, "isActive">): string | null => {
    if (!canNow) return "Configura la verificación en dos pasos en «Mi perfil» para entrar a las cuentas.";
    if (!a.isActive) return "La cuenta está inhabilitada: nadie puede entrar hasta que se reactive.";
    return null;
  };

  const start = (a: Target) => {
    const why = blockedReason(a);
    if (why) {
      toast.error(why);
      return;
    }
    setTarget(a);
  };

  const confirm = async (reason: string) => {
    if (!target) return;
    try {
      const { slug } = await accounts.supportEntry(target.id, reason);
      // La membresía virtual de soporte llega con la sesión: si la cuenta es nueva, se refresca.
      if (!user?.tenantRoles.some((tr) => tr.tenant.slug === slug)) await refreshUser();
      setTarget(null);
      navigate(`/${slug}`);
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo entrar a la cuenta"));
    }
  };

  const dialog = (
    <ReasonDialog
      open={target !== null}
      title={`Entrar a ${target?.name ?? ""} como soporte`}
      description="Entrarás con el rol de soporte, sin ocupar un cupo de la cuenta. La entrada queda registrada con tu nombre, la fecha y el motivo, y el propietario la ve en la actividad de su cuenta."
      confirmLabel="Entrar a la cuenta"
      placeholder="Por ejemplo: el cliente pidió ayuda para configurar su canal de WhatsApp (ticket #123)"
      onClose={() => setTarget(null)}
      onConfirm={confirm}
    />
  );

  return { visible: roleAllows, blockedReason, start, dialog };
}
