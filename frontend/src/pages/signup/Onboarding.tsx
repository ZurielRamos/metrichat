import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Building2, MessageCircle, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AppLoader } from '../../components/AppLoader';
import { PHONE_COUNTRIES } from '../../lib/phoneCountries';
import { completeOnboarding, errorMessage, readSignupSource, salesWhatsappUrl } from '../../services/signup';
import { FormError, SignupShell, Spinner } from './SignupShell';
import { fieldClass, isPhoneValid, primaryBtn } from './signup.shared';

const TEAM_SIZES = [
  { value: '1-2', label: '1 a 2 personas' },
  { value: '3-4', label: '3 a 4 personas' },
  { value: '5-10', label: '5 a 10 personas' },
  { value: '11+', label: 'Más de 10' },
];

const ROLES = [
  { value: 'owner', label: 'Dueño o gerente' },
  { value: 'sales', label: 'Ventas' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'support', label: 'Atención al cliente' },
  { value: 'operations', label: 'Operaciones' },
  { value: 'it', label: 'Tecnología' },
  { value: 'other', label: 'Otro' },
];

const STEP_TITLES = [
  { icon: Building2, title: '¿Cómo se llama tu empresa?', text: 'Así se llamará tu cuenta en Metri.chat. Puedes cambiarlo después.' },
  { icon: Users, title: 'Cuéntanos de tu equipo', text: 'Con esto te recomendamos cómo empezar.' },
  { icon: MessageCircle, title: '¿A qué WhatsApp te contactamos?', text: 'Lo usaremos para ayudarte a configurar todo. Un número de WhatsApp es la mejor opción.' },
];

export function Onboarding() {
  const navigate = useNavigate();
  const { user, token, isLoading, applySession } = useAuth();

  const [step, setStep] = useState(0);
  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [role, setRole] = useState('');
  const [country, setCountry] = useState('57');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  if (isLoading) return <AppLoader />;
  if (!user) return <Navigate to="/register" replace />;
  if (user.isSuperAdmin) return <Navigate to="/admin" replace />;
  if (!user.needsOnboarding) {
    const first = user.tenantRoles[0]?.tenant.slug;
    return <Navigate to={first ? `/${first}` : '/pending'} replace />;
  }

  const canNext = [
    companyName.trim().length >= 2,
    !!teamSize && !!role,
    isPhoneValid(country, phone),
  ][step];

  async function submit() {
    setError('');
    setPhoneTaken(false);
    setBusy(true);
    try {
      const session = await completeOnboarding(
        {
          companyName: companyName.trim(),
          website: website.trim() || undefined,
          teamSize,
          role,
          phoneCountry: country,
          phone,
          source: readSignupSource(),
        },
        token ?? localStorage.getItem('token') ?? '',
      );
      navigate(applySession(session), { replace: true, state: { welcome: true } });
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      const message = errorMessage(err, 'No pudimos crear tu cuenta. Intenta de nuevo.');
      if (status === 401) navigate('/register', { replace: true });
      else if (status === 409 && /ya está configurada/i.test(message)) navigate('/', { replace: true });
      else {
        setPhoneTaken(status === 409 && /prueba gratis/i.test(message));
        setError(message);
        // Si el problema es de un dato de un paso anterior, vuelve a ese paso.
        if (/empresa|sitio web/i.test(message)) setStep(0);
        else if (/equipo|rol/i.test(message)) setStep(1);
      }
    } finally {
      setBusy(false);
    }
  }

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (!canNext || busy) return;
    if (step < 2) {
      setError('');
      setStep(step + 1);
    } else void submit();
  }

  const { icon: StepIcon, title, text } = STEP_TITLES[step];

  return (
    <SignupShell step={2}>
      <div className="flex items-center justify-between text-xs text-gray-400">
        <span>Paso {step + 1} de 3</span>
        {step > 0 && (
          <button
            type="button"
            onClick={() => {
              setError('');
              setStep(step - 1);
            }}
            disabled={busy}
            className="inline-flex items-center gap-1 font-medium text-gray-500 hover:text-gray-700 disabled:opacity-50"
          >
            <ArrowLeft size={14} /> Atrás
          </button>
        )}
      </div>

      <form onSubmit={next} noValidate className="mt-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#454898]/10 text-[#454898]">
              <StepIcon size={24} />
            </span>
            <h1 className="mt-5 text-2xl font-bold text-gray-900 tracking-tight">{title}</h1>
            <p className="mt-1.5 text-sm text-gray-500">{text}</p>

            <div className="mt-7 space-y-5">
              {step === 0 && (
                <>
                  <div>
                    <label htmlFor="companyName" className="block text-xs font-medium text-gray-700 mb-1.5">Nombre de la empresa</label>
                    <input
                      id="companyName"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      autoFocus
                      maxLength={100}
                      autoComplete="organization"
                      placeholder="Ej. Clínica Lumen"
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="website" className="block text-xs font-medium text-gray-700 mb-1.5">
                      Sitio web <span className="font-normal text-gray-400">(opcional)</span>
                    </label>
                    <input
                      id="website"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      inputMode="url"
                      autoComplete="url"
                      placeholder="www.tuempresa.com"
                      className={fieldClass}
                    />
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <fieldset>
                    <legend className="block text-xs font-medium text-gray-700 mb-2">¿Cuántas personas usarán la cuenta?</legend>
                    <div className="grid grid-cols-2 gap-2.5">
                      {TEAM_SIZES.map((t) => (
                        <button
                          key={t.value}
                          type="button"
                          aria-pressed={teamSize === t.value}
                          onClick={() => setTeamSize(t.value)}
                          className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-all ${
                            teamSize === t.value
                              ? 'border-[#454898] bg-[#454898]/5 text-[#454898] ring-2 ring-[#454898]/20'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label htmlFor="role" className="block text-xs font-medium text-gray-700 mb-1.5">¿Cuál es tu rol en la empresa?</label>
                    <select id="role" value={role} onChange={(e) => setRole(e.target.value)} className={fieldClass}>
                      <option value="" disabled>Selecciona tu opción</option>
                      {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                    </select>
                  </div>
                </>
              )}

              {step === 2 && (
                <div>
                  <label htmlFor="phone" className="block text-xs font-medium text-gray-700 mb-1.5">Número de WhatsApp</label>
                  <div className="flex gap-2">
                    <select
                      aria-label="País"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className={`${fieldClass} !w-[8.5rem] shrink-0 !px-3`}
                    >
                      {PHONE_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} +{c.code}</option>)}
                    </select>
                    <input
                      id="phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoFocus
                      autoComplete="tel-national"
                      placeholder={country === '57' ? '320 319 1584' : 'Tu número'}
                      className={fieldClass}
                    />
                  </div>
                  {phone.trim() !== '' && !isPhoneValid(country, phone) && (
                    <p className="mt-1.5 text-xs text-gray-500">
                      {country === '57' ? 'En Colombia es un celular de 10 dígitos, por ejemplo 320 319 1584.' : 'Escribe tu número completo, solo con dígitos.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="mt-6 space-y-2">
          <FormError>{error}</FormError>
          {phoneTaken && (
            <a href={salesWhatsappUrl('Hola, ya probé Metri.chat con este número y quiero continuar.')} target="_blank" rel="noopener" className="block text-center text-sm font-medium text-[#454898] hover:underline">
              Escribirnos por WhatsApp
            </a>
          )}
          <button type="submit" disabled={!canNext || busy} className={primaryBtn}>
            {busy ? (
              <span className="flex items-center justify-center gap-2"><Spinner /> Creando tu cuenta...</span>
            ) : step < 2 ? (
              'Continuar'
            ) : (
              'Ir a mi cuenta'
            )}
          </button>
          {step === 2 && <p className="text-center text-xs text-gray-400">Gratis para empezar · Sin tarjeta de crédito</p>}
        </div>
      </form>
    </SignupShell>
  );
}
