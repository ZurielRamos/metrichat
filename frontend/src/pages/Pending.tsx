import { TWO_FACTOR_SETUP_PATH, useAuth } from "@/context/AuthContext";
import { hasPlatformAccess } from "@/lib/platform";
import { Mail, Check, X, Loader2, LogOut, ShieldCheck, ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

export function Pending() {
  const { user, acceptInvite, declineInvite, logout } = useAuth();
  const navigate = useNavigate();
  const [accepting, setAccepting] = useState<string | null>(null);

  const handleAccept = async (tenantId: string) => {
    setAccepting(tenantId);
    await acceptInvite(tenantId);
    setAccepting(null);
    // After accepting, redirect to the tenant
    const invite = user?.pendingInvites.find((i) => i.tenantId === tenantId);
    if (invite) {
      navigate(`/${invite.tenant.slug}`, { replace: true });
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  // Equipo de la plataforma: entra a las cuentas como soporte sin que lo inviten, pero solo con la
  // verificación en dos pasos configurada (el acceso a cuentas de clientes es una acción crítica).
  if (user && hasPlatformAccess(user) && !user.pendingInvites?.length) {
    const needs2fa = !!user.twoFactor?.required && !user.twoFactor?.enabled;
    // Ya la tiene activa, pero esta sesión no pasó el segundo paso: hay que volver a entrar con el código.
    const needsCode = !!user.twoFactor?.required && !!user.twoFactor?.enabled && !user.twoFactor?.verified;
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted p-4">
        <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            {needs2fa ? "Configura la verificación en dos pasos" : needsCode ? "Vuelve a entrar con tu código" : "No pudimos abrir esta cuenta"}
          </h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
            {needs2fa
              ? "Como parte del equipo de la plataforma puedes entrar a cualquier cuenta como soporte, sin que te inviten. Para proteger los datos de los clientes, antes tienes que activar la verificación en dos pasos."
              : needsCode
                ? "Esta sesión no pasó la verificación en dos pasos. Cierra sesión y vuelve a entrar con el código de tu aplicación para abrir las cuentas de clientes."
                : "La cuenta no existe o está desactivada. Búscala en el panel de administración."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {needsCode && (
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300"
              >
                <LogOut className="h-4 w-4" /> Volver a iniciar sesión
              </button>
            )}
            {needs2fa && (
              <button
                onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300"
              >
                <ShieldCheck className="h-4 w-4" /> Configurar ahora
              </button>
            )}
            <button
              onClick={() => navigate("/admin/accounts")}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted"
            >
              <ArrowLeft className="h-4 w-4" /> Volver al panel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user?.pendingInvites?.length) {
    // No pending invites — show no access message
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted p-4">
        <div className="w-full max-w-md">
          <div className="bg-card rounded-2xl shadow-sm border border-border p-8 text-center">
            <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <LogOut className="h-6 w-6 text-muted-foreground" />
            </div>
            <h1 className="text-xl font-bold text-foreground">Sin acceso</h1>
            <p className="text-sm text-muted-foreground mt-2 max-w-xs mx-auto">
              Tu cuenta no tiene acceso a ninguna organización. Contacta a un administrador para que te invite.
            </p>
            <button
              onClick={handleLogout}
              className="mt-6 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-sm font-medium transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted p-4">
      <div className="w-full max-w-md">
        <div className="bg-card rounded-2xl shadow-sm border border-border p-8">
          <div className="text-center mb-6">
            <div className="h-14 w-14 rounded-full bg-brand-50 flex items-center justify-center mx-auto mb-4">
              <Mail className="h-6 w-6 text-brand-600" />
            </div>
            <h1 className="text-xl font-bold text-foreground">Invitaciones pendientes</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Acepta una invitación para acceder a la plataforma
            </p>
          </div>

          <div className="space-y-3">
            {user.pendingInvites.map((invite) => (
              <div key={invite.tenantId} className="p-4 rounded-xl border border-border bg-muted/50">
                <div className="flex items-center gap-3 mb-3">
                  {invite.tenant.iconPath ? (
                    <img
                      src={invite.tenant.iconPath.startsWith("http") ? invite.tenant.iconPath : `/${invite.tenant.iconPath}`}
                      alt=""
                      className="h-10 w-10 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-lg bg-brand-100 flex items-center justify-center text-sm font-bold text-brand-700">
                      {invite.tenant.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-semibold text-foreground">{invite.tenant.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Rol: {invite.role === "owner" ? "Propietario" : invite.role === "admin" ? "Administrador" : "Agente"}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleAccept(invite.tenantId)}
                    disabled={accepting === invite.tenantId}
                    className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-brand-700 hover:bg-brand-600 text-white text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    {accepting === invite.tenantId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Aceptar
                  </button>
                  <button
                    onClick={() => declineInvite(invite.tenantId)}
                    className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted text-sm font-medium transition-colors"
                  >
                    <X className="h-4 w-4" />
                    Rechazar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-center mt-4">
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  );
}
