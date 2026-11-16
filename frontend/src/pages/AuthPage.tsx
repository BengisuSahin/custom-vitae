import { type FormEvent, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth";
import { Alert, CheckIcon } from "../components/ui";

/** Sign-in and sign-up share one page; `mode` picks the form. */
export default function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signupAvailable, setSignupAvailable] = useState(true);

  useEffect(() => { api.authConfig().then((c) => setSignupAvailable(c.signupAvailable)).catch(() => {}); }, []);
  useEffect(() => { setError(""); }, [mode]);

  const signup = mode === "signup";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const user = signup ? await api.signup({ email, password, name }) : await api.login(email, password);
      setUser(user);
      navigate(from === "/login" || from === "/signup" ? "/" : from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <section className="auth-brand" aria-label="About Custom Vitae">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">CV<span className="brand-dot" /></span>
            <span className="brand-name">Custom Vitae</span>
          </div>
          <h1 className="auth-title">One master CV. A tailored version for every job.</h1>
          <ul className="auth-points">
            <li><CheckIcon />See how your CV covers each job requirement</li>
            <li><CheckIcon />Review every AI suggestion before it goes in</li>
            <li><CheckIcon />Keep the exact version you sent, per application</li>
          </ul>
          <p className="on-navy-muted small">Custom Vitae only rephrases, reorders and selects. It never invents experience.</p>
        </section>

        <section className="auth-card" aria-labelledby="auth-h">
          <h2 id="auth-h" className="h1-md">{signup ? "Create your account" : "Welcome back"}</h2>
          <p className="muted">{signup ? "It takes a few seconds. Your CVs stay private to your account." : "Sign in to your applications."}</p>

          {error && <Alert>{error}</Alert>}

          <form className="stack-md" onSubmit={submit}>
            {signup && (
              <label className="field">
                <span className="field-label">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} />
              </label>
            )}
            <label className="field">
              <span className="field-label">Email</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
            </label>
            <div className="field">
              <label className="field-label" htmlFor="pw">Password</label>
              <div className="password-row">
                <input id="pw" type={showPassword ? "text" : "password"} required minLength={signup ? 8 : undefined}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  autoComplete={signup ? "new-password" : "current-password"} aria-describedby={signup ? "pw-hint" : undefined} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPassword((s) => !s)}
                  aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
              </div>
              {signup && <span id="pw-hint" className="muted xsmall">At least 8 characters.</span>}
            </div>
            <button className="btn btn-primary btn-lg" disabled={busy}>
              {busy ? (signup ? "Creating account…" : "Signing in…") : (signup ? "Create account" : "Sign in")}
            </button>
          </form>

          {signup ? (
            <p className="muted small">Already have an account? <Link to="/login" state={location.state}>Sign in</Link></p>
          ) : signupAvailable ? (
            <p className="muted small">New to Custom Vitae? <Link to="/signup" state={location.state}>Create an account</Link></p>
          ) : (
            <p className="muted small">New accounts are invite-only right now.</p>
          )}
        </section>
      </div>
    </div>
  );
}
