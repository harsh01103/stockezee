import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { OwnerLoginDialog } from '@/features/auth/OwnerLoginDialog';
import axios from 'axios';
import {
  EMAIL_LINK_ERROR,
  OPENED_CONFIRMATION_LINK,
  OPENED_RECOVERY_LINK,
  authService,
  isOwnerEmail,
  type AuthMode,
  type AuthUser,
} from '@/features/auth/authService';

interface AuthContextType {
  /** Truthy whenever a user is signed in (kept for components that only check for a session). */
  session: { user: AuthUser } | null;
  user: AuthUser | null;
  isOwner: boolean;
  requestOwnerLogin: () => void;
  loading: boolean;
  mode: AuthMode;
  /** True after the user opened a Supabase password-recovery link: show the "set new password" form. */
  recovery: boolean;
  clearRecovery: () => void;
  /** The user arrived from the sign-up confirmation link: their email is verified, now they log in. */
  justVerified: boolean;
  /** Message from an expired / invalid email link. */
  linkError: string | null;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  isOwner: false,
  requestOwnerLogin: () => {},
  loading: true,
  mode: authService.mode,
  recovery: false,
  clearRecovery: () => {},
  justVerified: false,
  linkError: null,
  logout: async () => {},
});

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [ownerLoginOpen, setOwnerLoginOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(OPENED_RECOVERY_LINK);
  const [justVerified, setJustVerified] = useState(false);
  // While a confirmation link is being turned into "verified, please log in", ignore the temporary session.
  const confirming = useRef(OPENED_CONFIRMATION_LINK);

  useEffect(() => {
    const prompt = () => setOwnerLoginOpen(true);
    window.addEventListener('terminal-owner-login', prompt);
    return () => window.removeEventListener('terminal-owner-login', prompt);
  }, []);

  useEffect(() => {
    const id = axios.interceptors.request.use(async (config) => {
      const url = String(config.url || '');
      const isApiCall = url.startsWith('/api') || url.startsWith(`${window.location.origin}/api`);
      if (isApiCall && !config.headers?.Authorization) {
        const token = await authService.getAccessToken();
        if (token) {
          config.headers = config.headers ?? {};
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
      return config;
    });
    return () => axios.interceptors.request.eject(id);
  }, []);

  useEffect(() => {
    let alive = true;
    const start = confirming.current
      ? authService.signOut().then(() => {
          confirming.current = false;
          if (alive) setJustVerified(true);
          window.history.replaceState(null, '', `${window.location.pathname}#/login`);
          return null;
        })
      : authService.current();
    if (EMAIL_LINK_ERROR) window.history.replaceState(null, '', `${window.location.pathname}#/login`);
    start
      .then((u) => alive && setUser(u))
      .catch(() => alive && setUser(null))
      .finally(() => alive && setLoading(false));
    const off = authService.subscribe((u, event) => {
      if (confirming.current) return;
      if (event === 'recovery') setRecovery(true);
      setUser(u);
      setLoading(false);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  const logout = useCallback(async () => {
    await authService.signOut();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextType>(() => {
    // While a recovery link is being completed the temporary session must not unlock the app.
    const activeUser = recovery ? null : user;
    return {
      session: user ? { user } : null,
      user: activeUser,
      isOwner: authService.mode === 'supabase' && isOwnerEmail(activeUser?.email),
      requestOwnerLogin: () => setOwnerLoginOpen(true),
      loading,
      mode: authService.mode,
      recovery,
      clearRecovery: () => {
        setRecovery(false);
        if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
          window.history.replaceState(null, '', `${window.location.pathname}#/login`);
        }
      },
      justVerified,
      linkError: EMAIL_LINK_ERROR,
      logout,
    };
  }, [user, loading, recovery, justVerified, logout]);

  return <AuthContext.Provider value={value}>{children}{ownerLoginOpen && <OwnerLoginDialog onClose={() => setOwnerLoginOpen(false)} />}</AuthContext.Provider>;
};
