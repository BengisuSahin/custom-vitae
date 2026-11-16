import { type FormEvent, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../auth";
import { Alert } from "../components/ui";

export default function AccountPage() {
  const { user, signOut, setUser } = useAuth();
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!user) return null;

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await api.deleteAccount(password);
      setUser(null);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="stack-lg narrow">
      <h1>Account</h1>

      <section className="card stack-sm" aria-labelledby="me-h">
        <h2 id="me-h" className="h2">Your details</h2>
        <dl className="details">
          <dt>Name</dt><dd>{user.name || "–"}</dd>
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Member since</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd>
        </dl>
        <div><button className="btn" onClick={signOut}>Sign out</button></div>
      </section>

      <section className="card stack-sm danger-zone" aria-labelledby="del-h">
        <h2 id="del-h" className="h2">Delete account</h2>
        <p className="muted">
          This permanently deletes your account, master CV, applications and every CV version.
          It can't be undone. Download any PDFs you want to keep first.
        </p>
        {error && <Alert>{error}</Alert>}
        {!confirming ? (
          <div><button className="btn danger" onClick={() => setConfirming(true)}>Delete my account…</button></div>
        ) : (
          <form className="stack-sm" onSubmit={deleteAccount}>
            <label className="field">
              <span className="field-label">Enter your password to confirm</span>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
            </label>
            <div className="row wrap">
              <button className="btn btn-danger" disabled={busy || !password}>{busy ? "Deleting…" : "Permanently delete everything"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => { setConfirming(false); setPassword(""); setError(""); }}>Cancel</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
