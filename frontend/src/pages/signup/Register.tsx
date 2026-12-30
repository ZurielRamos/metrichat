import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Eye, EyeOff } from 'lucide-react';
import { useGoogleLogin } from '@react-oauth/google';
import { useAuth } from '../../context/AuthContext';
import { captureSignupSource, errorMessage, signupWithGoogle, startSignup } from '../../services/signup';
import { FormError, SignupShell, Spinner } from './SignupShell';
import { SIGNUP_EMAIL_KEY, fieldClass, primaryBtn } from './signup.shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function Register() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { applySession } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => params.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [trap, setTrap] = useState(''); // Campo trampa: una persona nunca lo ve ni lo llena.
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // De dónde llegó la persona (anuncio, correo, buscador) para el seguimiento comercial.
  useEffect(() => captureSignupSource(location.search), [location.search]);

  const valid = name.trim().length >= 2 && EMAIL_RE.test(email.trim()) && password.length >= 8 && accepted;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setError('');
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const sent = await startSignup({ name: name.trim(), email: cleanEmail, password, hp: trap });
      try {
        sessionStorage.setItem(SIGNUP_EMAIL_KEY, cleanEmail);
      } catch {
        /* sin almacenamiento: el correo viaja en el estado de navegación */
      }
      navigate('/register/verify', { state: { email: cleanEmail, resendInSeconds: sent.resendInSeconds } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const googleSignup = useGoogleLogin({
    flow: 'implicit',
    onSuccess: async (tokenResponse) => {
      setError('');
      setBusy(true);
      try {
        const session = await signupWithGoogle(tokenResponse.access_token);
        navigate(applySession(session), { replace: true });
      } catch (err) {
        setError(errorMessage(err, 'No pudimos registrarte con Google.'));
      } finally {
        setBusy(false);
      }
    },
    onError: () => setError('No pudimos conectar con Google. Intenta de nuevo.'),
  });

  return (
    <SignupShell step={0}>
      <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Crea tu cuenta gratis</h1>
      <p className="mt-1.5 text-sm text-gray-500">Empieza en minutos. No necesitas tarjeta de crédito.</p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4">
        <div>
          <label htmlFor="name" className="block text-xs font-medium text-gray-700 mb-1.5">Nombre completo</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Tu nombre" maxLength={100} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="email" className="block text-xs font-medium text-gray-700 mb-1.5">Correo electrónico</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="nombre@empresa.com" className={fieldClass} />
        </div>
        <div>
          <label htmlFor="password" className="block text-xs font-medium text-gray-700 mb-1.5">Contraseña</label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              maxLength={128}
              className={`${fieldClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {/* Campo trampa para bots: fuera de pantalla y sin foco. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            No llenar
            <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </label>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-gray-600 cursor-pointer select-none">
          <span className="relative mt-0.5 flex h-4 w-4 shrink-0">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="peer absolute inset-0 h-4 w-4 cursor-pointer appearance-none rounded border border-gray-300 bg-white transition-colors checked:border-[#454898] checked:bg-[#454898] focus-visible:ring-2 focus-visible:ring-[#454898]/40"
            />
            <Check size={12} strokeWidth={3} aria-hidden="true" className="pointer-events-none absolute left-0.5 top-0.5 text-white opacity-0 peer-checked:opacity-100" />
          </span>
          <span>
            Acepto los{' '}
            <a href="/terms" target="_blank" rel="noopener" className="font-medium text-[#454898] hover:underline">términos del servicio</a>{' '}
            y la{' '}
            <a href="/privacy" target="_blank" rel="noopener" className="font-medium text-[#454898] hover:underline">política de privacidad</a>.
          </span>
        </label>

        <FormError>{error}</FormError>

        <button type="submit" disabled={!valid || busy} className={primaryBtn}>
          {busy ? <span className="flex items-center justify-center gap-2"><Spinner /> Enviando código...</span> : 'Crear cuenta'}
        </button>

        <div className="relative">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200" /></div>
          <div className="relative flex justify-center text-xs"><span className="px-3 bg-white text-gray-400">o</span></div>
        </div>

        <button
          type="button"
          onClick={() => googleSignup()}
          disabled={busy}
          className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700 disabled:opacity-50"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          Registrarme con Google
        </button>
      </form>

      <p className="mt-8 text-center text-sm text-gray-500">
        ¿Ya tienes una cuenta?{' '}
        <Link to="/login" className="font-medium text-[#454898] hover:text-[#383b7d]">Inicia sesión</Link>
      </p>
    </SignupShell>
  );
}
