import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import CvPaper, { type ReviewHandlers } from "../components/CvPaper";
import { Alert, LockIcon, ShieldIcon } from "../components/ui";
import {
  SECTIONS, acceptAll, dateTime, pendingCount, requirementState, score, toFinalCv, updateItem,
} from "../lib/cv";
import type { ApplicationDetail, VersionContent, VersionDto } from "../types";

export default function EditorPage() {
  const versionId = Number(useParams().versionId);
  const navigate = useNavigate();
  const [version, setVersion] = useState<VersionDto | null>(null);
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [content, setContent] = useState<VersionContent | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<VersionContent | null>(null);

  useEffect(() => {
    setVersion(null); setContent(null);
    api.getVersion(versionId).then((v) => {
      setVersion(v); setContent(v.content); latest.current = v.content;
      return api.getApplication(v.applicationId).then(setApp);
    }).catch((e) => setError(e.message));
  }, [versionId]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!latest.current || !version || version.sentAt) return;
    setSaveState("saving");
    try {
      const v = await api.saveVersion(version.id, latest.current);
      setVersion((prev) => (prev ? { ...prev, updatedAt: v.updatedAt, score: v.score } : prev));
      setSaveState("saved");
    } catch (e) {
      setSaveState("error");
      setError((e as Error).message);
    }
  }, [version]);

  // Autosave shortly after each change.
  const change = (next: VersionContent) => {
    setContent(next);
    latest.current = next;
    setSaveState("unsaved");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 700);
  };

  // Save pending edits when leaving the page (runs on unmount only).
  const flushRef = useRef(flush);
  const stateRef = useRef(saveState);
  flushRef.current = flush;
  stateRef.current = saveState;
  useEffect(() => () => { if (stateRef.current === "unsaved") void flushRef.current(); }, []);

  if (!version || !content || !app) {
    return error ? <Alert>{error}</Alert> : <p className="muted">Loading…</p>;
  }

  const locked = !!version.sentAt;
  const s = score(content);
  const pending = pendingCount(content);
  const reqs = app.analysis?.requirements ?? [];
  const gaps = reqs.filter((r) => requirementState(r, content) === "gap");

  const review: ReviewHandlers | null = locked ? null : {
    accept: (id) => change(updateItem(content, id, (i) => ({ ...i, decision: "ACCEPTED" }))),
    reject: (id) => change(updateItem(content, id, (i) => ({ ...i, decision: "REJECTED" }))),
    undo: (id) => change(updateItem(content, id, (i) => ({ ...i, decision: "PENDING" }))),
    edit: (id, text) => change(updateItem(content, id, (i) => ({
      ...i, suggested: text, kind: "MANUAL", decision: "ACCEPTED", reason: "Edited by you",
    }))),
  };

  const toggleSection = (key: string) => {
    const hidden = new Set(content.hiddenSections ?? []);
    if (hidden.has(key)) hidden.delete(key); else hidden.add(key);
    change({ ...content, hiddenSections: [...hidden] });
  };

  const markSent = async () => {
    if (!confirm(`Mark v${version.versionNumber} as sent to ${app.company}? It will be locked as the exact copy they received. Further changes go into a new draft.`)) return;
    setBusy("send"); setError("");
    try {
      await flush();
      const v = await api.sendVersion(version.id);
      setVersion(v); setContent(v.content);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  const newDraft = async () => {
    setBusy("copy"); setError("");
    try {
      const v = await api.copyVersion(version.id);
      navigate(`/versions/${v.id}/edit`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  const exportPdf = async () => {
    await flush();
    const prev = document.title;
    document.title = `${content.header.fullName || "CV"} - ${app.company} v${version.versionNumber}`;
    window.print(); // Print dialog → Save as PDF. Print CSS shows only the final CV.
    document.title = prev;
  };

  const present = SECTIONS.filter(({ key }) => {
    switch (key) {
      case "summary": return !!(content.summary?.original || content.summary?.suggested);
      case "experience": return content.experience.length > 0;
      case "skills": return content.skills.length > 0;
      case "projects": return content.projects.length > 0;
      case "education": return content.education.length > 0;
      case "certifications": return content.certifications.length > 0;
      case "languages": return content.languages.length > 0;
      default: return false;
    }
  });

  return (
    <div className="stack-md">
      <div className="page-head no-print">
        <div className="stack-xs">
          <Link to="/" className="back">← Applications</Link>
          <div className="row wrap">
            <h1 className="h1-md">{app.company} · {app.role}</h1>
            {locked
              ? <span className="badge-dark"><LockIcon />v{version.versionNumber} · Sent {dateTime(version.sentAt)}</span>
              : <span className="badge-coral-soft">v{version.versionNumber} · Draft</span>}
          </div>
          <span className="muted small">
            Based on {version.baseLabel}
            {!locked && ` · ${saveState === "saving" ? "saving…" : saveState === "unsaved" ? "unsaved changes" : saveState === "error" ? "not saved" : "autosaved"}`}
          </span>
        </div>
        <div className="row wrap">
          <Link to={`/applications/${app.id}/versions?v=${version.id}`} className="btn">Versions</Link>
          <button className="btn" onClick={exportPdf}>Export PDF</button>
          {locked ? (
            <button className="btn btn-primary" onClick={newDraft} disabled={!!busy}>New draft from v{version.versionNumber}</button>
          ) : (
            <button className="btn btn-primary" onClick={markSent} disabled={!!busy}>Mark as sent &amp; lock</button>
          )}
        </div>
      </div>

      {error && <div className="no-print"><Alert>{error}</Alert></div>}

      <div className="editor-grid no-print">
        <aside className="card stack-sm" aria-labelledby="req-h">
          <h2 id="req-h" className="h3">Job requirements</h2>
          {reqs.length === 0 && <p className="muted small">No analysis for this job post yet.</p>}
          <ul className="req-mini">
            {reqs.map((r) => {
              const st = requirementState(r, content);
              return (
                <li key={r.id}>
                  <span className={`dot dot-${st}`} aria-hidden="true" />
                  <span className="stack-2">
                    <span className="strong small">{r.text}</span>
                    <span className="muted xsmall">{st === "covered" ? "Covered" : st === "partial" ? "Partly covered" : "Not in master CV"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <Link to={`/applications/${app.id}/analysis`} className="small strong">View full job post</Link>
        </aside>

        <section aria-label="CV preview" className="paper-wrap">
          <CvPaper content={content} review={review} />
        </section>

        <aside className="stack-md">
          <section className="card-navy stack-sm" aria-labelledby="score-h">
            <h2 id="score-h" className="on-navy-muted small strong">Match with job post</h2>
            <div className="row wrap baseline">
              <span className="big-score">{s}%</span>
              <span className="on-navy-muted small">from {content.baseScore}% in {version.baseLabel === "Master CV" ? "master CV" : version.baseLabel}</span>
            </div>
            <div className="score-track" aria-hidden="true"><div className="score-fill" style={{ width: `${s}%` }} /></div>
            {!locked && (
              <div className="row space-between wrap">
                <span className="strong">{pending === 0 ? "All suggestions reviewed" : `${pending} suggestion${pending === 1 ? "" : "s"} to review`}</span>
                {pending > 0 && <button className="btn btn-primary btn-sm" onClick={() => change(acceptAll(content))}>Accept all</button>}
              </div>
            )}
          </section>

          {gaps.length > 0 && (
            <section className="card-warn stack-xs" aria-labelledby="guard-h">
              <div className="row"><ShieldIcon /><h2 id="guard-h" className="small strong">Honesty check</h2></div>
              <p className="small">
                {joinList(gaps.map((g) => g.text))} {gaps.length === 1 ? "is" : "are"} in the job post but not in your master CV.
                Custom Vitae won't add {gaps.length === 1 ? "it" : "them"} unless you confirm {gaps.length === 1 ? "it is" : "they are"} true.
              </p>
              <Link to="/master" className="small strong warn-link">Add to master CV…</Link>
            </section>
          )}

          <section className="card stack-xs" aria-labelledby="sec-h">
            <h2 id="sec-h" className="h3">Sections in this version</h2>
            {present.map(({ key, label }) => (
              <label key={key} className="check">
                <input type="checkbox" checked={!(content.hiddenSections ?? []).includes(key)}
                  onChange={() => toggleSection(key)} disabled={locked} />
                {label}
              </label>
            ))}
          </section>

          <section className="card-mint stack-xs" aria-labelledby="ver-h">
            <h2 id="ver-h" className="small strong">How versions work</h2>
            <p className="small">
              {locked
                ? `This is the exact copy ${app.company} received. Start a new draft to change anything.`
                : `Drafts autosave. "Mark as sent" freezes this exact CV as the copy ${app.company} received. Further edits start v${(app.versions[0]?.versionNumber ?? version.versionNumber) + 1}.`}
            </p>
          </section>
        </aside>
      </div>

      <div className="print-only">
        <CvPaper cv={toFinalCv(content)} />
      </div>
    </div>
  );
}

function joinList(xs: string[]) {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
