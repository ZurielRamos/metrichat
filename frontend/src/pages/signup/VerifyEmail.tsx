import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { errorMessage, resendSignupCode, verifySignup } from '../../services/signup';
import { CodeInput } from './CodeInput';
import { FormError, SignupShell, Spinner } from './SignupShell';
import { SIGNUP_EMAIL_KEY } from './signup.shared';

export function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { applySession } = useAuth();
  const state = (location.state ?? {}) as { email?: string; resendInSeconds?: number };

  const email = (() => {
    if (state.email) return state.email;
    try {
      return sessionStorage.getItem(SIGNUP_EMAIL_KEY) ?? '';
    } catch {
      return '';
    }
  })();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(state.resendInSeconds ?? 60);
  const lastTried = useRef('');

  // Cuenta regresiva para poder pedir otro código.
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit(value: string) {
    if (busy || value.length !== 6 || lastTried.current === value) return;
    lastTried.current = value;
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const session = await verifySignup(email, value);
      try {
        sessionStorage.removeItem(SIGNUP_EMAIL_KEY);
      } catch {
        /* nada que limpiar */
      }
      navigate(applySession(session), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'No pudimos verificar el código.'));
      setCode('');
      lastTried.current = '';
    } finally {
      setBusy(false);
    }
  }

  function handleChange(next: string) {
    setCode(next);
    setError('');
    if (next.length === 6) void submit(next);
  }

  async function resend() {
    if (wait > 0 || busy) return;
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const sent = await resendSignupCode(email);
      setWait(sent.resendInSeconds);
      setCode('');
      lastTried.current = '';
      setInfo('Listo. Si el correo existe, te enviamos un código nuevo.');
    } catch (err) {
      setError(errorMessage(err, 'No pudimos reenviar el código.'));
    } finally {
      setBusy(false);
    }
  }

  if (!email) return <Navigate to="/register" replace />;

  return (
    <SignupShell step={1}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#454898]/10 text-[#454898]">
        <MailCheck size={24} />
      </span>
      <h1 className="mt-5 text-3xl font-bold text-gray-900 tracking-tight">Revisa tu correo</h1>
      <p className="mt-1.5 text-sm text-gray-500">
        Enviamos un código de 6 dígitos a <strong className="text-gray-700 break-all">{email}</strong>. Escríbelo aquí para continuar.
      </p>

      <div className="mt-8">
        <CodeInput value={code} onChange={handleChange} disabled={busy} invalid={!!error} />
        <div className="mt-3 min-h-5">
          <FormError>{error}</FormError>
          {info && !error && <p role="status" className="text-xs text-emerald-600">{info}</p>}
        </div>
      </div>

      {busy && (
        <p className="mt-2 flex items-center justify-center gap-2 text-sm text-gray-500" role="status">
          <Spinner /> Verificando...
        </p>
      )}

      <div className="mt-6 text-center text-sm text-gray-500">
        {wait > 0 ? (
          <span>Puedes pedir otro código en {wait} s</span>
        ) : (
          <button type="button" onClick={resend} disabled={busy} className="font-medium text-[#454898] hover:text-[#383b7d] disabled:opacity-50">
            Reenviar código
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-xs text-gray-400">¿No lo ves? Revisa la carpeta de spam o correo no deseado.</p>
      <p className="mt-6 text-center text-sm text-gray-500">
        <Link to="/register" className="font-medium text-[#454898] hover:text-[#383b7d]">Usar otro correo</Link>
      </p>
    </SignupShell>
  );
}
