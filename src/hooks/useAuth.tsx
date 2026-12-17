import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ApiError,
  apiFetch,
  getStoredActiveOrgId,
  getStoredSessionToken,
  setSessionExpiredHandler,
  setStoredActiveOrgId,
  setStoredSessionToken,
} from '../services/api.ts';
import type { OrganizationSummary, UserProfile } from '../types/reliant.ts';

interface AuthContextValue {
  user: UserProfile | null;
  organizations: OrganizationSummary[];
  activeOrg: OrganizationSummary | null;
  loading: boolean;
  sessionExpired: boolean;
  dbUnavailable: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    email: string;
    password: string;
    fullName: string;
    organizationName?: string;
  }) => Promise<{ emailVerification?: { sent: boolean; configured: boolean; message?: string } }>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [dbUnavailable, setDbUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(() => getStoredActiveOrgId());

  const refreshProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    setDbUnavailable(false);
    try {
      const profile = await apiFetch<UserProfile>('/auth/me', { skipAuthCheck: true });
      setUser(profile);
      setSessionExpired(false);

      const stored = getStoredActiveOrgId();
      const matched =
        profile.organizations.find((o) => o.id === stored) ||
        profile.organizations.find((o) => o.id === profile.activeOrganizationId) ||
        profile.organizations[0] ||
        null;

      if (matched) {
        setActiveOrgId(matched.id);
        setStoredActiveOrgId(matched.id);
      } else {
        setActiveOrgId(null);
        setStoredActiveOrgId(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setStoredSessionToken(null);
      } else if (err instanceof ApiError && err.status === 503) {
        setDbUnavailable(true);
        setError(err.message);
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setStoredSessionToken(null);
      setSessionExpired(true);
    });
    if (getStoredSessionToken()) {
      void refreshProfile();
    } else {
      // Also check if HttpOnly cookie session is active
      void refreshProfile();
    }
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    setSessionExpired(false);
    setError(null);
    const res = await apiFetch<{
      sessionToken: string;
      activeOrganizationId: string | null;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthCheck: true,
    });
    setStoredSessionToken(res.sessionToken);
    if (res.activeOrganizationId) {
      setStoredActiveOrgId(res.activeOrganizationId);
      setActiveOrgId(res.activeOrganizationId);
    }
    await refreshProfile();
  };

  const register = async (input: {
    email: string;
    password: string;
    fullName: string;
    organizationName?: string;
  }) => {
    setSessionExpired(false);
    setError(null);
    const res = await apiFetch<{
      sessionToken: string;
      organization: OrganizationSummary;
      emailVerification?: { sent: boolean; configured: boolean; message?: string };
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
      skipAuthCheck: true,
    });
    setStoredSessionToken(res.sessionToken);
    if (res.organization?.id) {
      setStoredActiveOrgId(res.organization.id);
      setActiveOrgId(res.organization.id);
    }
    await refreshProfile();
    return { emailVerification: res.emailVerification };
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', skipAuthCheck: true });
    } catch {
      // Clear local session regardless
    } finally {
      setStoredSessionToken(null);
      setStoredActiveOrgId(null);
      setUser(null);
      setActiveOrgId(null);
      setSessionExpired(false);
    }
  };

  const switchOrganization = async (orgId: string) => {
    setActiveOrgId(orgId);
    setStoredActiveOrgId(orgId);
    try {
      await apiFetch('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ activeOrganizationId: orgId }),
      });
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch organization');
    }
  };

  const organizations = user?.organizations || [];
  const activeOrg =
    organizations.find((o) => o.id === activeOrgId) ||
    organizations.find((o) => o.id === user?.activeOrganizationId) ||
    organizations[0] ||
    null;

  return (
    <AuthContext.Provider
      value={{
        user,
        organizations,
        activeOrg,
        loading,
        sessionExpired,
        dbUnavailable,
        error,
        login,
        register,
        logout,
        switchOrganization,
        refreshProfile,
        clearSessionExpired: () => setSessionExpired(false),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
