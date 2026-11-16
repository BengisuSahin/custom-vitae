import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import CvPaper from "../components/CvPaper";
import { Alert, LockIcon, StatusSelect } from "../components/ui";
import { dateTime, diffCv, shortDate, toFinalCv, type ChangeKind } from "../lib/cv";
import type { ApplicationDetail, MasterCv, Status, VersionDto } from "../types";

interface Entry {
  key: string;            // version id, or "master"
  name: string;
  match: number | null;
  sent: string | null;
  date: string;
  note: string;
  cv: MasterCv;
  version: VersionDto | null;
}

export default function VersionsPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [versions, setVersions] = useState<VersionDto[]>([]);
  const [showPost, setShowPost] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const a = await api.getApplication(id);
    setApp(a);
    setVersions(await Promise.all(a.versions.map((v) => api.getVersion(v.id))));
  };
  useEffect(() => { load().catch((e) => setError(e.message)); }, [id]);

  const entries: Entry[] = useMemo(() => {
    if (!app) return [];
    const list: Entry[] = versions.map((v) => ({
      key: String(v.id), name: `v${v.versionNumber}`, match: v.score, sent: v.sentAt,
      date: v.sentAt ? `Sent ${dateTime(v.sentAt)}` : `Draft · ${dateTime(v.updatedAt)}`,
      note: v.note, cv: toFinalCv(v.content), version: v,
    }));
    if (app.masterSnapshot) {
      list.push({ key: "master", name: "Master CV", match: app.analysis?.masterMatch ?? null, sent: null,
        date: `Snapshot taken ${shortDate(app.createdAt)}`, note: "Your master CV as it was when this application started.",
        cv: app.masterSnapshot, version: null });
    }
    return list;
  }, [app, versions]);

  if (!app) return error ? <Alert>{error}</Alert> : <p className="muted">Loading…</p>;

  const selKey = params.get("v") ?? entries[0]?.key;
  const selIdx = Math.max(0, entries.findIndex((e) => e.key === selKey));
  const sel = entries[selIdx];
  const prev = entries[selIdx + 1];
  const changes = sel && prev ? diffCv(prev.cv, sel.cv) : [];
  const firstSent = [...versions].reverse().find((v) => v.sentAt)?.sentAt;
  const latest = versions[0];

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setError("");
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  const copy = (v: VersionDto) => run("copy", async () => {
    const n = await api.copyVersion(v.id);
    navigate(`/versions/${n.id}/edit`);
  });

  const remove = (v: VersionDto) => run("delete", async () => {
    if (!confirm(`Delete draft v${v.versionNumber}? This can't be undone.`)) return;
    await api.deleteVersion(v.id);
    setParams({});
    await load();
  });

  const changeStatus = (status: Status) => run("status", async () => setApp(await api.updateApplication(id, { status })));

  const print = () => {
    const prevTitle = document.title;
    document.title = `${sel.cv.header.fullName || "CV"} - ${app.company} ${sel.name}`;
    window.print();
    document.title = prevTitle;
  };

  return (
    <div className="stack-lg">
      <div className="stack-xs no-print">
        <Link to="/" className="back">← Applications</Link>
        <div className="page-head">
          <div className="stack-xs">
            <h1 className="h1-md">{app.company} · {app.role}</h1>
            <div className="row wrap muted">
              <StatusSelect status={app.status} label="Application status" onChange={changeStatus} />
              <span>Started {shortDate(app.createdAt)}{firstSent ? ` · First sent ${shortDate(firstSent)}` : ""} · Updated {shortDate(app.updatedAt)}</span>
            </div>
          </div>
          <div className="row wrap">
            <button className="btn" onClick={() => setShowPost((s) => !s)} aria-expanded={showPost}>
              {showPost ? "Hide job post" : "View job post snapshot"}
            </button>
            {latest ? (
              latest.sentAt
                ? <button className="btn btn-primary" onClick={() => copy(latest)} disabled={!!busy}>New draft from v{latest.versionNumber}</button>
                : <Link className="btn btn-primary" to={`/versions/${latest.id}/edit`}>Continue v{latest.versionNumber}</Link>
            ) : (
              <Link className="btn btn-primary" to={`/applications/${app.id}/analysis`}>Tailor CV</Link>
            )}
          </div>
        </div>
      </div>

      {error && <div className="no-print"><Alert>{error}</Alert></div>}

      {showPost && (
        <section className="card stack-sm no-print" aria-label="Job post snapshot">
          {app.jobUrl && <a href={app.jobUrl} target="_blank" rel="noreferrer">Original post ↗</a>}
          <div className="post-text">{app.jobPostText}</div>
        </section>
      )}

      <div className="split no-print">
        <section className="card stack-sm split-side-wide" aria-labelledby="tl-h">
          <h2 id="tl-h" className="h2">Versions</h2>
          {entries.map((e) => {
            const on = e.key === sel?.key;
            return (
              <button key={e.key} className={`version-card ${on ? "on" : ""}`} aria-pressed={on}
                onClick={() => setParams({ v: e.key })}>
                <span className="row">
                  <span className="version-card-name">{e.name}</span>
                  {e.sent && <span className="badge-dark xsmall"><LockIcon />Sent · locked</span>}
                  <span className="grow" />
                  {e.match != null && <span className={`match-pill ${on ? "on" : ""}`}>{e.match}%</span>}
                </span>
                <span className="version-card-note">{e.note}</span>
                <span className="muted xsmall">{e.date}</span>
              </button>
            );
          })}
        </section>

        {sel && (
          <section className="split-main stack-md" aria-labelledby="diff-h">
            <div className="card stack-md">
              <div className="row space-between wrap">
                <h2 id="diff-h" className="h2-lg">{prev ? `${sel.name} compared with ${prev.name}` : `${sel.name}`}</h2>
                <span className="badge-violet">
                  {prev
                    ? `${changes.length} change${changes.length === 1 ? "" : "s"}${prev.match != null && sel.match != null ? ` · match ${prev.match}% → ${sel.match}%` : ""}`
                    : sel.key === "master" ? "Starting point for v1" : "First version"}
                </span>
              </div>
              {prev && changes.length === 0 && <p className="muted">No differences in the CV text.</p>}
              {changes.map((c, i) => (
                <div key={i} className="change">
                  <div className="row wrap">
                    <span className={`kind kind-${kindClass(c.kind)}`}>{c.kind}</span>
                    <span className="strong">{c.where}</span>
                  </div>
                  <div className="before-after">
                    <div className="before"><span className="ba-label">Before</span><span>{c.before}</span></div>
                    <div className="after"><span className="ba-label">After</span><span>{c.after}</span></div>
                  </div>
                </div>
              ))}
              {!prev && (
                <div className="paper-mini"><CvPaper cv={sel.cv} /></div>
              )}
            </div>

            <div className="actions-navy">
              <span className="actions-title">{sel.name} actions</span>
              <button className="btn btn-coral" onClick={print}>{sel.sent ? "Download PDF as sent" : "Download PDF"}</button>
              {sel.version && !sel.version.sentAt && (
                <Link className="btn btn-on-navy" to={`/versions/${sel.version.id}/edit`}>Open in editor</Link>
              )}
              {sel.version && (
                <button className="btn btn-on-navy" onClick={() => copy(sel.version!)} disabled={!!busy}>Restore as new draft</button>
              )}
              {sel.version && (
                <Link className="btn btn-on-navy" to={`/new?base=${sel.version.id}`}>Start another application from it</Link>
              )}
              {sel.version && !sel.version.sentAt && (
                <button className="btn btn-on-navy" onClick={() => remove(sel.version!)} disabled={!!busy}>Delete draft</button>
              )}
            </div>
          </section>
        )}
      </div>

      {sel && <div className="print-only"><CvPaper cv={sel.cv} /></div>}
    </div>
  );
}

function kindClass(k: ChangeKind) {
  return k.toLowerCase();
}
