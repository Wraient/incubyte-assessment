import {cache} from "./queries";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { api, setTokenProvider, type AuthUser } from "./api-client";

const TOKEN_KEY = "incubyte-token";
const USER_KEY = "incubyte-user";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredUser(): AuthUser | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    window.localStorage.getItem(TOKEN_KEY),
  );
  const [user, setUser] = useState<AuthUser | null>(readStoredUser);

  useLayoutEffect(() => {
    setTokenProvider(() => token);
  }, [token]);

  const persist = (nextToken: string, nextUser: AuthUser) => {
    window.localStorage.setItem(TOKEN_KEY, nextToken);
    window.localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  };

  const value: AuthContextValue = {
    user,
    token,
    async login(email, password) {
      const result = await api.login(email, password);
      persist(result.token, result.user);
    },
    async register(email, password) {
      const result = await api.register(email, password);
      persist(result.token, result.user);
    },
    logout() {
      cache.removeQueries({queryKey:["tickets"]});
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
