import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Fingerprint, KeyRound, Mail, MessageCircle, MessageSquareText, ShieldCheck, Smartphone } from "lucide-react";
import { readChallenge, useAuth, type TwoFactorMethod } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import logo from "@/assets/logo-metrichat.svg";
import { FormError, Spinner } from "./signup/SignupShell";

const METHOD_INFO: Record<TwoFactorMethod, { label: string; icon: typeof ShieldCheck }> = {
  passkey: { label: "Llave de acceso", icon: Fingerprint },
  totp: { label: "App autenticadora", icon: Smartphone },
  email: { label: "Código por correo", icon: Mail },
  whatsapp: { label: "Código por WhatsApp", icon: MessageCircle },
  sms: { label: "Código por SMS", icon: MessageSquareText },
  recovery: { label: "Código de recuperación", icon: KeyRound },
};

const errorOf = (err: any, fallback: string) => {
  // El navegador cancela o no encuentra la llave: NotAllowedError / AbortError.
  if (err?.name === "NotAllowedError" || err?.name === "AbortError") return "Se canceló la llave de acceso. Intenta de nuevo o usa otro método.";
  return err?.response?.data?.message || err?.message || fallback;
};

/**
 * Segundo paso del inicio de sesión de los usuarios de plataforma. Muestra primero el método preferido
 * y permite cambiar a cualquiera de los que la persona registró.
 *
 * Los códigos van en campos de texto (no NumberField): son códigos, no cantidades, y pueden empezar por cero.
 */
export function TwoFactorChallenge() {
  const { verifyTwoFactor, verifyWithPasskey, sendTwoFactorCode } = useAuth();
  const branding = useBranding();
  const navigate = useNavigate();
  const [challenge] = useState(readChallenge);
  const [method, setMethod] = useState<TwoFactorMethod | null>(() => challenge?.preferred ?? challenge?.methods[0] ?? null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (!challenge || !method) return <Navigate to="/login" replace />;

  const go = (dest: string) => navigate(dest === "/" ? "/pending" : dest, { replace: true });
  const fail = (err: any, fallback: string) => {
    const message = errorOf(err, fallback);
    setError(message);
    setCode("");
    if (/expiró/i.test(message) && !/llave/i.test(message)) setTimeout(() => navigate("/login", { replace: true }), 1500);
  };

  const choose = (m: TwoFactorMethod) => {
    setMethod(m);
    setCode("");
    setError("");
    setSentTo(null);
  };

  const usePasskey = async () => {
    setError("");
    setBusy(true);
    try {
      go(await verifyWithPasskey());
    } catch (err) {
      fail(err, "La llave de acceso no fue aceptada");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (method !== "email" && method !== "whatsapp" && method !== "sms") return;
    setError("");
    setBusy(true);
    try {
      const out = await sendTwoFactorCode(method);
      setSentTo(out.sentTo);
      setCooldown(out.resendInSeconds);
    } catch (err) {
      fail(err, "No se pudo enviar el código");
    } finally {
      setBusy(false);
    }
  };

  const isRecovery = method === "recovery";
  const valid = isRecovery ? code.replace(/[^a-z0-9]/gi, "").length === 10 : /^\d{6}$/.test(code);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setError("");
    setBusy(true);
    try {
      go(await verifyTwoFactor(code, method));
    } catch (err) {
      fail(err, "No se pudo verificar el código");
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    "w-full px-4 py-3 rounded-lg border border-gray-200 text-gray-900 bg-[#f6f7fb] outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#454898]/30 focus:border-[#454898]";
  const Icon = METHOD_INFO[method].icon;
  const others = challenge.methods.filter((m) => m !== method);
  const sendsCode = method === "email" || method === "whatsapp" || method === "sms";
  const needsSend = sendsCode && !sentTo;

  const description = {
    passkey: "Usa tu huella, Face ID, Windows Hello o tu llave física.",
    totp: `Abre tu app autenticadora y escribe el código de 6 dígitos de ${branding.name}.`,
    email: sentTo ? `Enviamos un código a ${sentTo}.` : `Te enviaremos un código a tu correo (${challenge.email}).`,
    whatsapp: sentTo ? `Enviamos un código por WhatsApp a ${sentTo}.` : "Te enviaremos un código por WhatsApp a tu número registrado.",
    sms: sentTo ? `Enviamos un SMS a ${sentTo}.` : "Te enviaremos un código por SMS a tu número registrado.",
    recovery: "Escribe uno de tus códigos de recuperación. Cada código sirve una sola vez.",
  }[method];

  return (
    <div className="min-h-screen flex items-center justify-center bg-white px-8 py-12">
      <div className="w-full max-w-sm">
        <img src={logo} alt={branding.name} className="h-9 mb-12" />
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#454898]/10 text-[#454898]">
          <Icon className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">{METHOD_INFO[method].label}</h1>
        <p className="mt-1.5 text-sm text-gray-500">{description}</p>

        <div className="mt-8 space-y-4">
          {method === "passkey" ? (
            <>
              <FormError>{error}</FormError>
              <button
                type="button"
                autoFocus
                disabled={busy}
                onClick={usePasskey}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#454898] py-2.5 text-sm font-semibold text-white hover:bg-[#3a3d82] disabled:opacity-50"
              >
                {busy ? <Spinner /> : <Fingerprint className="h-4 w-4" />} Usar llave de acceso
              </button>
            </>
          ) : needsSend ? (
            <>
              <FormError>{error}</FormError>
              <button
                type="button"
                disabled={busy}
                onClick={send}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#454898] py-2.5 text-sm font-semibold text-white hover:bg-[#3a3d82] disabled:opacity-50"
              >
                {busy && <Spinner />} Enviar código
              </button>
            </>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-4">
              {isRecovery ? (
                <input
                  key="recovery"
                  autoFocus
                  aria-label="Código de recuperación"
                  className={`${inputClass} font-mono uppercase tracking-widest`}
                  placeholder="XXXXX-XXXXX"
                  maxLength={11}
                  autoComplete="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                />
              ) : (
                <input
                  key={method}
                  autoFocus
                  aria-label="Código de 6 dígitos"
                  className={`${inputClass} text-center font-mono text-2xl tracking-[0.5em]`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              )}
              <FormError>{error}</FormError>
              <button
                type="submit"
                disabled={!valid || busy}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#454898] py-2.5 text-sm font-semibold text-white hover:bg-[#3a3d82] disabled:opacity-50"
              >
                {busy && <Spinner />} Verificar
              </button>
              {sendsCode && (
                <button type="button" disabled={cooldown > 0 || busy} onClick={send} className="w-full text-sm text-[#454898] hover:underline disabled:text-gray-400 disabled:no-underline">
                  {cooldown > 0 ? `Reenviar en ${cooldown} s` : "Reenviar código"}
                </button>
              )}
            </form>
          )}
        </div>

        {others.length > 0 && (
          <div className="mt-8">
            <p className="mb-2 text-xs font-medium text-gray-500">Probar otro método</p>
            <div className="space-y-1.5">
              {others.map((m) => {
                const I = METHOD_INFO[m].icon;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => choose(m)}
                    className="flex w-full items-center gap-2.5 rounded-lg border border-gray-200 px-3 py-2 text-left text-sm text-gray-700 hover:border-[#454898] hover:text-[#454898]"
                  >
                    <I className="h-4 w-4" /> {METHOD_INFO[m].label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end text-sm">
          <button type="button" className="text-gray-500 hover:underline" onClick={() => navigate("/login", { replace: true })}>
            Volver
          </button>
        </div>
        <p className="mt-6 text-xs text-gray-400">
          Si perdiste tus dispositivos y los códigos de recuperación, pide a otro owner de la plataforma que reinicie tu verificación.
        </p>
      </div>
    </div>
  );
}
