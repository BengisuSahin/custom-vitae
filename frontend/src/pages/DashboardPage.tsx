import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Alert, MatchBar, PlusIcon, SearchIcon, StatusSelect, statusLabel } from "../components/ui";
import { appLink, relative, shortDate } from "../lib/cv";
import { STATUSES, type ApplicationSummary, type MasterDto, type Overview, type Status } from "../types";

const AVATAR_TONES = ["tone-violet", "tone-coral", "tone-mint", "tone-amber", "tone-blue", "tone-grey"];

export default function DashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [master, setMaster] = useState<MasterDto | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Status | "ALL">("ALL");

  useEffect(() => {
    Promise.all([api.overview(), api.getMaster()])
      .then(([o, m]) => { setOverview(o); setMaster(m); })
      .catch((e) => setError(e.message));
  }, []);

  const apps = overview?.applications ?? [];

  const stats = useMemo(() => {
    const active = apps.filter((a) => a.status === "DRAFT" || a.status === "APPLIED" || a.status === "INTERVIEW").length;
    const interviews = apps.filter((a) => a.status === "INTERVIEW").length;
    const versions = apps.reduce((s, a) => s + a.versionCount, 0);
    const scored = apps.filter((a) => a.latest);
    const avg = scored.length ? Math.round(scored.reduce((s, a) => s + (a.latest?.score ?? 0), 0) / scored.length) : null;
    return { active, interviews, versions, avg };
  }, [apps]);

  const visible = apps.filter((a) =>
    (filter === "ALL" || a.status === filter) &&
    `${a.company} ${a.role}`.toLowerCase().includes(query.trim().toLowerCase()));

  const changeStatus = async (id: number, status: Status) => {
    try {
      await api.updateApplication(id, { status });
      setOverview((o) => o && { ...o, applications: o.applications.map((a) => (a.id === id ? { ...a, status } : a)) });
    } catch (e) { setError((e as Error).message); }
  };

  const masterEmpty = master && !master.cv.header.fullName && master.stats.roles === 0;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div className="stack-xs">
          <h1>Your applications</h1>
          <p className="lead">One master CV, a tailored version for every job.</p>
        </div>
        <Link to="/new" className="btn btn-primary btn-lg"><PlusIcon />New application</Link>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="stat-grid">
        <Stat tone="violet" label="Active applications" value={stats.active} />
        <Stat tone="coral" label="Interviews" value={stats.interviews} />
        <Stat tone="mint" label="CV versions" value={stats.versions} />
        <Stat tone="navy" label="Avg. match after tailoring" value={stats.avg == null ? "–" : `${stats.avg}%`} />
      </div>

      <div className="split">
        <section className="card card-flush split-main" aria-labelledby="apps-h">
          <div className="card-toolbar">
            <h2 id="apps-h" className="h2">All applications</h2>
            <div className="row wrap">
              <label className="search">
                <SearchIcon />
                <span className="sr-only">Search applications</span>
                <input type="search" placeholder="Search role or company" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <label className="pill-select">
                <span className="sr-only">Filter by status</span>
                <select value={filter} onChange={(e) => setFilter(e.target.value as Status | "ALL")}>
                  <option value="ALL">Status: All</option>
                  {STATUSES.map((s) => <option key={s} value={s}>Status: {statusLabel(s)}</option>)}
                </select>
              </label>
            </div>
          </div>

          {overview && apps.length === 0 ? (
            <div className="empty">
              <h3 className="h2">Start with your first job post</h3>
              <ol className="empty-steps">
                <li><Link to="/master">Set up your master CV</Link> once: everything you have done.</li>
                <li>Paste a job post. Custom Vitae compares it with your CV.</li>
                <li>Review the tailoring suggestions, then send and lock the version.</li>
              </ol>
              <Link to={masterEmpty ? "/master" : "/new"} className="btn btn-primary">
                {masterEmpty ? "Set up master CV" : "New application"}
              </Link>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Role · Company</th><th>Status</th><th>CV version</th><th>Match</th><th>Updated</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((a, i) => (
                    <tr key={a.id}>
                      <td>
                        <div className="row">
                          <span className={`avatar-sq ${AVATAR_TONES[i % AVATAR_TONES.length]}`} aria-hidden="true">
                            {a.company.charAt(0).toUpperCase()}
                          </span>
                          <div className="stack-2">
                            <span className="strong">{a.role}</span>
                            <span className="muted small">{[a.company, a.location].filter(Boolean).join(" · ")}</span>
                          </div>
                        </div>
                      </td>
                      <td><StatusSelect status={a.status} label={`Status of ${a.company}`} onChange={(s) => changeStatus(a.id, s)} /></td>
                      <td><VersionCell a={a} /></td>
                      <td><MatchBar value={a.latest?.score ?? a.masterMatch} /></td>
                      <td className="muted">{relative(a.updatedAt)}</td>
                      <td className="right">
                        <Link to={appLink(a)} className="btn btn-soft btn-sm" aria-label={`Open ${a.company}`}>Open</Link>
                      </td>
                    </tr>
                  ))}
                  {overview && visible.length === 0 && (
                    <tr><td colSpan={6} className="muted center">No applications match your search.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="split-side stack-md">
          <section className="card-navy stack-sm" aria-labelledby="master-h">
            <div className="row space-between">
              <h2 id="master-h" className="h2">Master CV</h2>
              <span className="badge-coral">Source of truth</span>
            </div>
            <p className="on-navy-muted">
              Everything tailored versions draw from. Custom Vitae only rephrases, reorders and selects.
              It never invents experience.
            </p>
            <div className="mini-stats">
              <MiniStat value={master?.stats.roles ?? 0} label="Roles" />
              <MiniStat value={master?.stats.bullets ?? 0} label="Bullets" />
              <MiniStat value={master?.stats.skills ?? 0} label="Skills" />
            </div>
            <Link to="/master" className="btn btn-white">{masterEmpty ? "Set up master CV" : "Edit master CV"}</Link>
          </section>

          <NeedsAttention overview={overview} masterEmpty={!!masterEmpty} legacyText={!!master?.legacyText} />
        </aside>
      </div>
    </div>
  );
}

function Stat({ tone, label, value }: { tone: string; label: string; value: number | string }) {
  return (
    <div className={`stat stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

function MiniStat({ value, label }: { value: number; label: string }) {
  return <div className="mini-stat"><span className="mini-stat-value">{value}</span><span className="mini-stat-label">{label}</span></div>;
}

function VersionCell({ a }: { a: ApplicationSummary }) {
  if (!a.latest) {
    return <div className="stack-2"><span className="version-name">–</span><span className="muted small">{a.analyzed ? "Analysed · not tailored" : "Not analysed"}</span></div>;
  }
  const v = a.latest;
  return (
    <div className="stack-2">
      <span className="version-name">v{v.versionNumber}</span>
      <span className="muted small">{v.sentAt ? `Sent ${shortDate(v.sentAt)} · locked` : "Draft · not sent"}</span>
    </div>
  );
}

function NeedsAttention({ overview, masterEmpty, legacyText }: { overview: Overview | null; masterEmpty: boolean; legacyText: boolean }) {
  if (!overview) return null;
  const items: { key: string; tone: "coral" | "violet"; title: string; text: string; to: string }[] = [];

  if (masterEmpty) {
    items.push({ key: "master", tone: "coral", title: "Master CV is empty", to: "/master",
      text: legacyText ? "Your earlier profile text is ready to import." : "Add your experience once; every version is built from it." });
  }
  for (const a of overview.applications) {
    if (a.latest && !a.latest.sentAt && a.status !== "REJECTED") {
      items.push({ key: `d${a.id}`, tone: "coral", title: `${a.company} draft not sent`, to: appLink(a),
        text: `v${a.latest.versionNumber} is ready at ${a.latest.score}% match${a.latest.pending ? `, ${a.latest.pending} suggestions to review` : ""}. Finish tailoring?` });
    } else if (!a.latest && a.status !== "REJECTED") {
      items.push({ key: `a${a.id}`, tone: "violet", title: `${a.company}: ready to tailor`, to: appLink(a),
        text: a.analyzed ? "The job post is analysed. Create your first version." : "Analyse the job post to start tailoring." });
    }
  }
  if (overview.sentBeforeMasterChange > 0) {
    const n = overview.sentBeforeMasterChange;
    items.push({ key: "changed", tone: "violet", title: `Master CV changed after ${n} sent version${n === 1 ? "" : "s"}`, to: "/master",
      text: "Sent versions stay locked. New tailoring uses the updated master CV." });
  }

  return (
    <section className="card stack-sm" aria-labelledby="attn-h">
      <h2 id="attn-h" className="h2">Needs attention</h2>
      {items.length === 0 ? <p className="muted">Nothing right now. Nice.</p> : items.slice(0, 5).map((it) => (
        <Link key={it.key} to={it.to} className={`attention attention-${it.tone}`}>
          <span className="attention-dot" aria-hidden="true" />
          <span className="stack-2">
            <span className="strong">{it.title}</span>
            <span className="muted small">{it.text}</span>
          </span>
        </Link>
      ))}
    </section>
  );
}
