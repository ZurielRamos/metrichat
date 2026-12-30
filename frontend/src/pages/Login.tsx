import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Check, MessageCircle, Sparkles, Zap } from 'lucide-react';
import { useGoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';
import { SIGNUP_URL } from '../services/signup';
import { useBranding } from '../context/BrandingContext';
import logo from '../assets/logo-metrichat.svg';
import icon from '../assets/icono-metrichat.svg';

export function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem('rememberedEmail') || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => !!localStorage.getItem('rememberedEmail'));
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [redirectTo, setRedirectTo] = useState('');
  const [ripples, setRipples] = useState<{ x: number; y: number; id: number }[]>([]);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { login, loginWithGoogle } = useAuth();
  const branding = useBranding();
  const navigate = useNavigate();

  const googleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setError('');
      setIsSubmitting(true);
      try {
        // Exchange access_token for id_token via Google's userinfo or use credential flow
        const dest = await loginWithGoogle(tokenResponse.access_token);
        setRedirectTo(dest);
        setIsExiting(true);
      } catch (err: any) {
        const message = err?.response?.data?.message || 'Error al iniciar sesión con Google';
        setError(message);
      } finally {
        setIsSubmitting(false);
      }
    },
    onError: () => setError('Error al conectar con Google'),
    flow: 'implicit',
  });

  function handleRipple(e: React.MouseEvent<HTMLButtonElement>) {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = Date.now();
    setRipples((prev) => [...prev, { x, y, id }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 600);
  }

  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const isFormValid = isValidEmail && password.trim().length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!isFormValid) {
      return;
    }

    setIsSubmitting(true);

    try {
      const dest = await login(email, password);
      if (rememberMe) {
        localStorage.setItem('rememberedEmail', email);
      } else {
        localStorage.removeItem('rememberedEmail');
      }
      setRedirectTo(dest);
      setIsExiting(true);
    } catch (err: any) {
      const message =
        err?.response?.data?.message || 'Error al iniciar sesión';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClass = `w-full px-4 py-2.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-[#f6f7fb] outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#454898]/30 focus:border-[#454898] ${error ? 'border-red-400' : 'border-gray-200'}`;

  return (
    <div className="min-h-screen flex bg-white">
      {/* Left side - Login form */}
      <div className="flex-1 flex items-center justify-center px-8 py-12">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={isExiting ? { opacity: 0, y: -40 } : { opacity: 1, y: 0 }}
          transition={{ duration: isExiting ? 1 : 0.6, ease: [0.22, 1, 0.36, 1] }}
          onAnimationComplete={() => {
            if (isExiting) {
              navigate(redirectTo === '/' ? '/pending' : redirectTo, { replace: true });
            }
          }}
          className="w-full max-w-sm"
        >
          <img src={logo} alt={branding.name} className="h-9 mb-12" />

          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Iniciar sesión</h1>
          <p className="mt-1.5 text-sm text-gray-500">
            Ingresa tus credenciales para acceder a {branding.name}
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-gray-700 mb-1.5">
                Correo electrónico
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="nombre@empresa.com"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-gray-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Escribe tu contraseña"
                  className={`${inputClass} pr-11`}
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
              <p className={`mt-1.5 text-xs h-4 transition-opacity duration-200 ${error ? 'text-red-500 opacity-100' : 'opacity-0'}`}>
                {error || '\u00A0'}
              </p>
            </div>

            {/* Remember me + Forgot password */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={rememberMe}
                  onClick={() => setRememberMe(!rememberMe)}
                  className={`h-[18px] w-[18px] rounded border flex items-center justify-center transition-all duration-200 cursor-pointer ${
                    rememberMe
                      ? 'bg-[#454898] border-[#454898]'
                      : 'border-gray-300 bg-white hover:border-[#454898]'
                  }`}
                >
                  <motion.svg
                    viewBox="0 0 12 10"
                    className="h-2.5 w-2.5"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <motion.path
                      d="M1 5.5L4 8.5L11 1.5"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: rememberMe ? 1 : 0 }}
                      transition={{ duration: 0.3, ease: 'easeOut' }}
                    />
                  </motion.svg>
                </button>
                <label
                  onClick={() => setRememberMe(!rememberMe)}
                  className="text-sm text-gray-600 cursor-pointer select-none"
                >
                  Recordarme
                </label>
              </div>
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="text-sm text-[#454898] hover:text-[#383b7d] font-medium transition-colors"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            <button
              ref={buttonRef}
              type="submit"
              disabled={!isFormValid || isSubmitting}
              onClick={handleRipple}
              className="relative w-full bg-[#454898] hover:bg-[#383b7d] text-white font-medium py-2.5 px-4 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm overflow-hidden shadow-md shadow-[#454898]/20"
            >
              {ripples.map((ripple) => (
                <span
                  key={ripple.id}
                  className="absolute rounded-full bg-white/30 animate-[ripple_0.6s_ease-out]"
                  style={{ left: ripple.x - 50, top: ripple.y - 50, width: 100, height: 100 }}
                />
              ))}
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Ingresando...
                </span>
              ) : (
                'Iniciar sesión'
              )}
            </button>

            {/* Divider */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-white text-gray-400">o continúa con</span>
              </div>
            </div>

            {/* Google button */}
            <button
              type="button"
              onClick={() => googleLogin()}
              className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Continuar con Google
            </button>
          </form>

          <p className="mt-8 text-center text-sm text-gray-500">
            ¿No tienes cuenta?{' '}
            <a href={SIGNUP_URL} className="font-medium text-[#454898] hover:text-[#383b7d]">Empieza gratis</a>
          </p>

          <p className="mt-6 text-center text-xs text-gray-400">
            © {new Date().getFullYear()} {branding.name}
          </p>
        </motion.div>
      </div>

      {/* Right side - Showcase */}
      <motion.div
        className="hidden lg:flex flex-1 items-center justify-center px-12 relative overflow-hidden bg-gradient-to-br from-[#f4f5fb] to-[#e9ebf8]"
        initial={{ opacity: 1, x: 0 }}
        animate={isExiting ? { opacity: 0, x: 120 } : { opacity: 1, x: 0 }}
        transition={{ duration: isExiting ? 1 : 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Decorative blobs */}
        <div className="absolute -top-40 -right-40 h-[28rem] w-[28rem]" style={{ background: "radial-gradient(circle, rgba(69,72,152,0.14) 0%, rgba(69,72,152,0) 65%)" }} />
        <div className="absolute -bottom-48 -left-40 h-[32rem] w-[32rem]" style={{ background: "radial-gradient(circle, rgba(124,131,230,0.22) 0%, rgba(124,131,230,0) 65%)" }} />

        <div className="relative z-10 w-full max-w-lg text-center">
          <div className="inline-flex items-center gap-2 rounded-lg bg-white/80 px-4 py-2 shadow-sm text-sm font-semibold text-gray-900">
            <Sparkles size={16} className="text-accent-500" />
            Todo tu equipo en un solo chat
          </div>

          <h2 className="mt-6 text-3xl font-extrabold leading-tight text-gray-900">
            Conversa, automatiza
            <br />
            <span className="text-[#454898]">y conecta mejor<span className="text-accent-500">.</span></span>
          </h2>

          {/* Illustration */}
          <div className="relative mx-auto mt-12 h-72 w-72">
            <div className="absolute inset-0 rounded-[3rem] bg-gradient-to-br from-white to-[#dfe2f7] shadow-xl shadow-[#454898]/10" />
            <motion.img
              src={icon}
              alt=""
              className="absolute inset-0 m-auto h-40 w-40 drop-shadow-xl"
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            />

            <motion.div
              className="absolute -left-14 top-6 flex items-center gap-2 rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-lg"
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#454898]/10 text-[#454898]">
                <MessageCircle size={15} />
              </span>
              <span className="text-xs font-medium text-gray-700">Nuevo mensaje</span>
            </motion.div>

            <motion.div
              className="absolute -right-12 top-28 flex items-center gap-2 rounded-2xl rounded-br-sm bg-white px-4 py-3 shadow-lg"
              animate={{ y: [0, 8, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <Check size={15} />
              </span>
              <span className="text-xs font-medium text-gray-700">Resuelto</span>
            </motion.div>

            <motion.div
              className="absolute -bottom-4 -left-6 flex items-center gap-2 rounded-2xl bg-accent-600 px-4 py-3 text-white shadow-lg"
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 1.2 }}
            >
              <Zap size={15} />
              <span className="text-xs font-medium">Flujo activo</span>
            </motion.div>
          </div>

          <p className="mt-14 text-sm text-gray-500">
            <span className="font-semibold text-gray-600">Centraliza tus canales</span> y automatiza las
            respuestas desde una sola plataforma.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
