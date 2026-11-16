import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { Alert, Steps, Working } from "../components/ui";

export default function NewApplicationPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const base = params.get("base");
  const [jobUrl, setJobUrl] = useState("");
  const [jobPostText, setJobPostText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [masterReady, setMasterReady] = useState<boolean | null>(null);

  useEffect(() => {
    api.getMaster().then((m) => setMasterReady(!!m.cv.header.fullName || m.stats.roles > 0)).catch(() => setMasterReady(null));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const app = await api.analyze({ jobUrl: jobUrl.trim() || undefined, jobPostText: jobPostText.trim() || undefined });
      navigate(`/applications/${app.id}/analysis${base ? `?base=${base}` : ""}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="stack-lg narrow">
      <div className="stack-sm">
        <Link to="/" className="back">← Applications</Link>
        <div className="page-head">
          <h1>New application</h1>
          <Steps current={1} />
        </div>
      </div>

      {masterReady === false && (
        <Alert tone="info">Your master CV is empty. <Link to="/master">Set it up first</Link>: the analysis compares the job post with it.</Alert>
      )}
      {base && <Alert tone="info">You'll start from the version you picked. Add the new job post below.</Alert>}
      {error && <Alert>{error}</Alert>}

      <form className="card stack-md" onSubmit={submit} aria-labelledby="post-h">
        <h2 id="post-h" className="h2">Job post</h2>
        <label className="field">
          <span className="field-label">Link</span>
          <input type="url" value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} placeholder="https://…" />
        </label>
        <label className="field">
          <span className="field-label">Or paste the description</span>
          <textarea rows={16} value={jobPostText} onChange={(e) => setJobPostText(e.target.value)}
            placeholder="Paste the whole post: responsibilities, requirements, nice-to-haves. This works more reliably than a link." />
        </label>
        <p className="muted small">If you add both, the pasted text is used and the link is saved for reference.</p>
        {busy && <Working>Reading the post and comparing it with your master CV. This takes 20–60 seconds…</Working>}
        <div>
          <button className="btn btn-primary btn-lg" disabled={busy || (!jobUrl.trim() && !jobPostText.trim())}>
            {busy ? "Analysing…" : "Analyse job post"}
          </button>
        </div>
      </form>
    </div>
  );
}
