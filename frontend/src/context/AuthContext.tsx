import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import type { PlatformPermission, PlatformRole } from '@/lib/platform';
import axios from 'axios';
import { startAuthentication } from '@simplewebauthn/browser';
import { lastAccountPath } from '@/lib/lastAccount';

export interface TenantFeatures {
  dashboard?: boolean;
  contactos?: boolean;
  projects?: boolean;
  comunicaciones?: boolean;
  automatizaciones?: boolean;
  [key: string]: unknown;
}

interface TenantRole {
  tenantId: string;
  role: string;
  /** Acceso de soporte de la plataforma a una cuenta a la que la persona no pertenece. */
  virtual?: boolean;
  tenant: {
    id: string;
    name: string;
    slug: string;
    iconPath: string | null;
    features?: TenantFeatures | null;
    /** 'trial' = prueba gratis en curso, 'expired' = vencida (solo lectura), 'active' = cuenta normal. */
    planStatus?: 'active' | 'trial' | 'expired';
    trialEndsAt?: string | null;
  };
}

interface PendingInvite {
  tenantId: string;
  role: string;
  tenant: {
    id: string;
    name: string;
    slug: string;
    iconPath: string | null;
  };
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  /** Rol de plataforma (equipo interno); independiente de los roles en cada cuenta. */
  platformRole?: PlatformRole | null;
  platformPermissions?: PlatformPermission[];
  /**
   * Verificación en dos pasos. `required`: tiene rol de plataforma. `verified`: esta sesión pasó el
   * segundo paso (sin ella no hay permisos de plataforma). `setupRequired`: aún no la configuró.
   */
  twoFactor?: {
    required: boolean;
    enabled: boolean;
    verified: boolean;
    setupRequired: boolean;
    /** Fecha límite para configurarla (ISO) mientras el plazo de gracia está vigente; null si no aplica. */
    graceUntil?: string | null;
  };
  needsPasswordSetup?: boolean;
  /** Se registró por su cuenta y falta el asistente (empresa, equipo, WhatsApp). */
  needsOnboarding?: boolean;
  avatarPath?: string | null;
  apiToken?: string | null;
  tenantRoles: TenantRole[];
  pendingInvites: PendingInvite[];
}

/** Respuesta de /auth/login y de los pasos del registro. */
export interface SessionResponse {
  access_token: string;
  user: AuthUser;
  redirectTo: string;
}

/** La contraseña fue correcta pero falta el segundo paso (usuarios de plataforma). */
export type TwoFactorMethod = 'passkey' | 'totp' | 'email' | 'whatsapp' | 'sms' | 'recovery';

export interface TwoFactorChallengeResponse {
  requires2fa: true;
  challengeToken: string;
  user: { name: string; email: string };
  methods: TwoFactorMethod[];
  preferred: TwoFactorMethod | null;
}

export const TWO_FACTOR_CHALLENGE_PATH = '/login/verificacion';
export const TWO_FACTOR_SETUP_PATH = '/seguridad/verificacion';

interface StoredChallenge {
  token: string;
  email: string;
  name: string;
  at: number;
  methods: TwoFactorMethod[];
  preferred: TwoFactorMethod | null;
}

const CHALLENGE_KEY = 'twoFactorChallenge';
/** El desafío dura 5 minutos en el servidor. */
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function saveChallenge(c: StoredChallenge) {
  try {
    sessionStorage.setItem(CHALLENGE_KEY, JSON.stringify(c));
  } catch {
    /* sin almacenamiento */
  }
}

/** Desafío pendiente del segundo paso, si sigue vigente. */
export function readChallenge(): StoredChallenge | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(CHALLENGE_KEY) ?? 'null') as StoredChallenge | null;
    return c && Date.now() - c.at < CHALLENGE_TTL_MS ? c : null;
  } catch {
    return null;
  }
}

function clearChallenge() {
  try {
    sessionStorage.removeItem(CHALLENGE_KEY);
  } catch {
    /* sin almacenamiento */
  }
}

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<string>;
  loginWithGoogle: (credential: string) => Promise<string>;
  /** Inicia la sesión con la respuesta del registro y devuelve a dónde llevar a la persona. */
  applySession: (data: SessionResponse | TwoFactorChallengeResponse) => string;
  /** Completa el segundo paso del inicio de sesión. Devuelve a dónde llevar a la persona. */
  verifyTwoFactor: (code: string, method?: TwoFactorMethod) => Promise<string>;
  verifyWithPasskey: () => Promise<string>;
  sendTwoFactorCode: (method: 'email' | 'whatsapp' | 'sms') => Promise<{ sentTo: string; resendInSeconds: number }>;
  logout: () => void;
  acceptInvite: (tenantId: string) => Promise<void>;
  declineInvite: (tenantId: string) => void;
  refreshUser: () => Promise<void>;
  /** Re-sincroniza cuentas e invitaciones en segundo plano (nunca cierra la sesión). */
  syncAccess: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(
    () => localStorage.getItem('token'),
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (token) {
      fetchProfile();
    } else {
      setIsLoading(false);
    }
  }, []);

  async function fetchProfile() {
    try {
      const { data } = await axios.get(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUser({
        id: data.id,
        name: data.name,
        email: data.email,
        isSuperAdmin: data.isSuperAdmin,
        platformRole: data.platformRole ?? null,
        platformPermissions: data.platformPermissions ?? [],
        twoFactor: data.twoFactor,
        needsPasswordSetup: data.needsPasswordSetup,
        needsOnboarding: data.needsOnboarding ?? false,
        avatarPath: data.avatarPath ?? null,
        apiToken: data.apiToken ?? null,
        tenantRoles: data.tenantRoles?.map((tr: any) => ({
          tenantId: tr.tenantId,
          role: tr.role,
          ...(tr.virtual ? { virtual: true } : {}),
          tenant: {
            id: tr.tenant.id,
            name: tr.tenant.name,
            slug: tr.tenant.slug,
            iconPath: tr.tenant.iconPath,
            features: tr.tenant.features ?? null,
            planStatus: tr.tenant.planStatus ?? 'active',
            trialEndsAt: tr.tenant.trialEndsAt ?? null,
          },
        })) ?? [],
        pendingInvites: data.pendingInvites?.map((tr: any) => ({
          tenantId: tr.tenantId,
          role: tr.role,
          ...(tr.virtual ? { virtual: true } : {}),
          tenant: {
            id: tr.tenant.id,
            name: tr.tenant.name,
            slug: tr.tenant.slug,
            iconPath: tr.tenant.iconPath,
          },
        })) ?? [],
      });
    } catch {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }

  async function syncAccess() {
    const current = token ?? localStorage.getItem('token');
    if (!current) return;
    try {
      const { data } = await axios.get(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${current}` },
      });
      const mapTenant = (tr: any) => ({
        tenantId: tr.tenantId,
        role: tr.role,
        ...(tr.virtual ? { virtual: true } : {}),
        tenant: {
          id: tr.tenant.id,
          name: tr.tenant.name,
          slug: tr.tenant.slug,
          iconPath: tr.tenant.iconPath,
          features: tr.tenant.features ?? null,
          planStatus: tr.tenant.planStatus ?? 'active',
          trialEndsAt: tr.tenant.trialEndsAt ?? null,
        },
      });
      setUser((prev) =>
        prev
          ? {
              ...prev,
              tenantRoles: data.tenantRoles?.map(mapTenant) ?? [],
              pendingInvites: data.pendingInvites?.map(mapTenant) ?? [],
            }
          : prev,
      );
    } catch {
      // Error de red o token vencido: se ignora, el interceptor de la app decide si cerrar sesión.
    }
  }

  /**
   * Guarda la sesión o, si la cuenta pide el segundo paso, el desafío (sin sesión todavía).
   * Devuelve a dónde llevar a la persona.
   */
  function handleAuthResponse(data: SessionResponse | TwoFactorChallengeResponse): string {
    if ('requires2fa' in data && data.requires2fa) {
      saveChallenge({
        token: data.challengeToken,
        email: data.user.email,
        name: data.user.name,
        at: Date.now(),
        methods: data.methods ?? ['totp', 'recovery'],
        preferred: data.preferred ?? null,
      });
      return TWO_FACTOR_CHALLENGE_PATH;
    }
    const session = data as SessionResponse;
    clearChallenge();
    localStorage.setItem('token', session.access_token);
    setToken(session.access_token);
    setUser(session.user);
    if (session.user.twoFactor?.setupRequired) return TWO_FACTOR_SETUP_PATH;
    return lastAccountPath(session.user, session.redirectTo);
  }

  async function login(email: string, password: string): Promise<string> {
    const { data } = await axios.post(`${API_BASE}/auth/login`, {
      email,
      password,
    });
    return handleAuthResponse(data);
  }

  async function loginWithGoogle(credential: string): Promise<string> {
    const { data } = await axios.post(`${API_BASE}/auth/google`, { credential });
    return handleAuthResponse(data);
  }

  function applySession(data: SessionResponse | TwoFactorChallengeResponse): string {
    return handleAuthResponse(data);
  }

  function currentChallenge(): StoredChallenge {
    const challenge = readChallenge();
    if (!challenge) throw new Error('La verificación expiró. Vuelve a iniciar sesión.');
    return challenge;
  }

  /** Segundo paso con un código: app, recuperación, correo o WhatsApp. */
  async function verifyTwoFactor(code: string, method?: TwoFactorMethod): Promise<string> {
    const { data } = await axios.post(`${API_BASE}/auth/2fa/verify`, { challengeToken: currentChallenge().token, code, method });
    return handleAuthResponse(data);
  }

  /** Segundo paso con una llave de acceso: el navegador pide la huella, Face ID o la llave física. */
  async function verifyWithPasskey(): Promise<string> {
    const challengeToken = currentChallenge().token;
    const { data: options } = await axios.post(`${API_BASE}/auth/2fa/passkey/options`, { challengeToken });
    const response = await startAuthentication({ optionsJSON: options });
    const { data } = await axios.post(`${API_BASE}/auth/2fa/passkey/verify`, { challengeToken, response });
    return handleAuthResponse(data);
  }

  /** Envía el código de inicio de sesión por correo, WhatsApp o SMS. */
  async function sendTwoFactorCode(method: 'email' | 'whatsapp' | 'sms'): Promise<{ sentTo: string; resendInSeconds: number }> {
    const { data } = await axios.post(`${API_BASE}/auth/2fa/send`, { challengeToken: currentChallenge().token, method });
    return data;
  }

  function logout() {
    clearChallenge();
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  }

  async function acceptInvite(tenantId: string) {
    await axios.post(`${API_BASE}/auth/accept-invite`, { tenantId }, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // Actualización inmediata: la cuenta pasa de invitación a acceso y aparece en el selector.
    setUser((prev) => {
      if (!prev) return prev;
      const invite = prev.pendingInvites.find((i) => i.tenantId === tenantId);
      return {
        ...prev,
        tenantRoles:
          invite && !prev.tenantRoles.some((tr) => tr.tenantId === tenantId)
            ? [...prev.tenantRoles, invite]
            : prev.tenantRoles,
        pendingInvites: prev.pendingInvites.filter((i) => i.tenantId !== tenantId),
      };
    });
    // Y se re-sincroniza con el servidor para traer datos completos (módulos habilitados, ícono...).
    await syncAccess();
  }

  async function declineInvite(tenantId: string) {
    await axios.post(`${API_BASE}/auth/decline-invite`, { tenantId }, {
      headers: { Authorization: `Bearer ${token}` },
    });
    setUser((prev) =>
      prev
        ? { ...prev, pendingInvites: prev.pendingInvites.filter((i) => i.tenantId !== tenantId) }
        : prev,
    );
    await syncAccess();
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        loginWithGoogle,
        applySession,
        verifyTwoFactor,
        verifyWithPasskey,
        sendTwoFactorCode,
        logout,
        acceptInvite,
        declineInvite,
        refreshUser: fetchProfile,
        syncAccess,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
