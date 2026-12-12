import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ErrorBanner, inputClass, primaryButtonClass } from "../../components/ui";
import { errorMessage } from "../../lib/api-client";
import { useAuth } from "../../lib/auth-store";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await auth.login(email, password);
      } else {
        await auth.register(email, password);
      }
      navigate(state?.returnTo ?? "/", { replace: true, state: { count: state?.count } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md auth px-4 py-12">
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">{mode === "login" ? "Log in" : "Create account"}</h1>
        <form className="mt-5 space-y-4" onSubmit={submit}>
          <ErrorBanner error={error} />
          <label className="block text-sm font-medium">
            Email
            <input
              className={inputClass}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className={inputClass}
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>
          <button className={`${primaryButtonClass} w-full`} disabled={busy} type="submit">
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Register"}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-neutral-500">
          {mode === "login" ? (
            <>
              New here?{" "}
              <Link
                state={state}
                replace
                className="font-medium text-neutral-900 underline"
                to="/register"
              >
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already registered?{" "}
              <Link
                state={state}
                replace
                className="font-medium text-neutral-900 underline"
                to="/login"
              >
                Log in
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
