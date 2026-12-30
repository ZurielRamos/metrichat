import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import axios from 'axios';
import { lastAccountPath } from '@/lib/lastAccount';

export interface TenantFeatures {
  dashboard?: boolean;
  contactos?: boolean;
  companies?: boolean;
  projects?: boolean;
  comunicaciones?: boolean;
  automatizaciones?: boolean;
  [key: string]: unknown;
}

interface TenantRole {
  tenantId: string;
  role: string;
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

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<string>;
  loginWithGoogle: (credential: string) => Promise<string>;
  /** Inicia la sesión con la respuesta del registro y devuelve a dónde llevar a la persona. */
  applySession: (data: SessionResponse) => string;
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
        needsPasswordSetup: data.needsPasswordSetup,
        needsOnboarding: data.needsOnboarding ?? false,
        avatarPath: data.avatarPath ?? null,
        apiToken: data.apiToken ?? null,
        tenantRoles: data.tenantRoles?.map((tr: any) => ({
          tenantId: tr.tenantId,
          role: tr.role,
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

  async function login(email: string, password: string): Promise<string> {
    const { data } = await axios.post(`${API_BASE}/auth/login`, {
      email,
      password,
    });

    localStorage.setItem('token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);

    return lastAccountPath(data.user, data.redirectTo);
  }

  async function loginWithGoogle(credential: string): Promise<string> {
    const { data } = await axios.post(`${API_BASE}/auth/google`, { credential });

    localStorage.setItem('token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);

    return lastAccountPath(data.user, data.redirectTo);
  }

  function applySession(data: SessionResponse): string {
    localStorage.setItem('token', data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return lastAccountPath(data.user, data.redirectTo);
  }

  function logout() {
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
