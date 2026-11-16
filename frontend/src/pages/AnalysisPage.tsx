import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { Alert, ArrowIcon, CheckIcon, Steps, Working } from "../components/ui";
import type { ApplicationDetail, ApplicationSummary } from "../types";

const EMPHASIS = ["Leadership and scale", "Hands-on technical depth", "Balanced"];

export default function AnalysisPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [others, setOthers] = useState<ApplicationSummary[]>([]);
  const [base, setBase] = useState(params.get("base") ?? "master");
  const [emphasis, setEmphasis] = useState(EMPHASIS[2]);
  const [busy, setBusy] = useState<"" | "tailor" | "analyze">("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.getApplication(id).then(setApp).catch((e) => setError(e.message));
    api.overview().then((o) => setOthers(o.applications.filter((a) => a.id !== id && a.latest))).catch(() => {});
  }, [id]);

  const analyze = async () => {
    setBusy("analyze"); setError("");
    try { setApp(await api.reanalyze(id)); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  const tailor = async () => {
    setBusy("tailor"); setError("");
    try {
      const v = await api.tailor(id, { baseVersionId: base === "master" ? undefined : Number(base), emphasis });
      navigate(`/versions/${v.id}/edit`);
    } catch (e) { setError((e as Error).message); setBusy(""); }
  };

  if (!app) return error ? <Alert>{error}</Alert> : <p className="muted">Loading…</p>;

  const a = app.analysis;
  const nextVersion = (app.versions[0]?.versionNumber ?? 0) + 1;
  const meta = [app.company, app.location, app.workMode, app.seniority].filter(Boolean).join(" · ");

  return (
    <div className="stack-lg">
      <div className="stack-sm">
        <Link to="/" className="back">← Applications</Link>
        <div className="page-head">
          <h1>{app.versions.length ? `${app.company} · analysis` : "New application"}</h1>
          <Steps current={2} />
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="split">
        <section className="card stack-md split-side-wide" aria-labelledby="post-h">
          <h2 id="post-h" className="h2">Job post</h2>
          {app.jobUrl && (
            <div className="field">
              <span className="field-label">Link</span>
              <a href={app.jobUrl} target="_blank" rel="noreferrer" className="link-box">{app.jobUrl}</a>
            </div>
          )}
          <div className="field">
            <span className="field-label" id="post-text-label">Description</span>
            <div className="post-text" tabIndex={0} aria-labelledby="post-text-label">{app.jobPostText}</div>
          </div>
          {a && (
            <div className="note-mint"><CheckIcon />Analysed and saved to this application. Later versions compare against the same text.</div>
          )}
        </section>

        <section className="split-main stack-md" aria-labelledby="an-h">
          <div className="banner-navy">
            <div className="stack-2">
              <h2 id="an-h" className="h1-sm">{app.role}</h2>
              <span className="on-navy-muted">{meta}</span>
            </div>
            {a && (
              <div className="row">
                <div className="score-tile score-tile-dark">
                  <span className="score-tile-label">Master CV match</span>
                  <span className="score-tile-value">{a.masterMatch}%</span>
                </div>
                <span className="coral-ink"><ArrowIcon /></span>
                <div className="score-tile score-tile-violet">
                  <span className="score-tile-label">Projected after tailoring</span>
                  <span className="score-tile-value">{a.projectedMin === a.projectedMax ? `${a.projectedMax}%` : `${a.projectedMin}–${a.projectedMax}%`}</span>
                </div>
              </div>
            )}
          </div>

          {!a ? (
            <div className="card stack-sm">
              <h3 className="h3">This job post hasn't been analysed yet</h3>
              <p className="muted">It was added before analysis existed. Analyse it to see how your master CV covers each requirement.</p>
              {busy === "analyze" && <Working>Comparing the job post with your master CV…</Working>}
              <div><button className="btn btn-primary" onClick={analyze} disabled={!!busy}>Analyse job post</button></div>
            </div>
          ) : (
            <>
              <div className="card">
                <h3 className="h3 mb">Requirements vs. your master CV</h3>
                <ul className="req-list">
                  {a.requirements.map((r) => (
                    <li key={r.id} className="req-row">
                      <span className={`req-chip req-${r.coverage.toLowerCase()}`}>{coverageLabel(r.coverage)}</span>
                      <div className="stack-2 grow">
                        <span className="strong">{r.text}</span>
                        <span className="muted small">{r.evidence}</span>
                      </div>
                      <span className="pill-soft">{r.importance === "MUST" ? "Must" : "Nice"}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {a.keywords.length > 0 && (
                <div className="card stack-sm">
                  <h3 className="h3">Keywords</h3>
                  <ul className="kw-list">
                    {a.keywords.map((k) => (
                      <li key={k.label} className={`kw ${k.inCvWording ? "kw-on" : "kw-off"}`}>
                        {k.label}<span className="sr-only">{k.inCvWording ? " (already in your CV)" : " (phrased differently or missing)"}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="muted small">Filled = already in your CV wording. Dashed = phrased differently in your CV, or missing. Tailoring aligns the wording where it's true.</p>
                </div>
              )}

              <div className="card tailor-form">
                <label className="field grow">
                  <span className="field-label">Start from</span>
                  <select value={base} onChange={(e) => setBase(e.target.value)}>
                    <option value="master">Master CV</option>
                    {app.versions.map((v) => <option key={v.id} value={v.id}>This application · v{v.versionNumber}</option>)}
                    {others.map((o) => o.latest && (
                      <option key={o.latest.id} value={o.latest.id}>{o.company} · v{o.latest.versionNumber} ({o.latest.score}% for that job)</option>
                    ))}
                    {base !== "master" && !app.versions.some((v) => String(v.id) === base)
                      && !others.some((o) => String(o.latest?.id) === base) && (
                      <option value={base}>The version you picked</option>
                    )}
                  </select>
                </label>
                <label className="field grow">
                  <span className="field-label">Emphasis</span>
                  <select value={emphasis} onChange={(e) => setEmphasis(e.target.value)}>
                    {EMPHASIS.map((x) => <option key={x}>{x}</option>)}
                  </select>
                </label>
                <button className="btn btn-primary btn-lg" onClick={tailor} disabled={!!busy}>
                  {busy === "tailor" ? "Tailoring…" : `Tailor CV → create v${nextVersion}`}
                </button>
                {busy === "tailor" && <div className="full"><Working>Writing suggestions for each section. This takes 30–90 seconds…</Working></div>}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function coverageLabel(c: "STRONG" | "PARTIAL" | "GAP") {
  return c === "STRONG" ? "Strong" : c === "PARTIAL" ? "Partial" : "Gap";
}
