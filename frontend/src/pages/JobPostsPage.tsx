import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { Alert, MatchBar, PlusIcon, StatusChip } from "../components/ui";
import { shortDate } from "../lib/cv";
import type { ApplicationSummary } from "../types";

export default function JobPostsPage() {
  const [apps, setApps] = useState<ApplicationSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { api.overview().then((o) => setApps(o.applications)).catch((e) => setError(e.message)); }, []);

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div className="stack-xs">
          <h1>Job posts</h1>
          <p className="lead">Every post you analysed, saved with its application. Later versions compare against the same text.</p>
        </div>
        <Link to="/new" className="btn btn-primary btn-lg"><PlusIcon />Add job post</Link>
      </div>
      {error && <Alert>{error}</Alert>}
      {apps && apps.length === 0 && <p className="muted">No job posts yet.</p>}
      <div className="post-grid">
        {apps?.map((a) => (
          <article key={a.id} className="card stack-sm">
            <div className="row space-between wrap">
              <StatusChip status={a.status} />
              <span className="muted small">Added {shortDate(a.createdAt)}</span>
            </div>
            <div className="stack-2">
              <h2 className="h3">{a.role}</h2>
              <span className="muted">{[a.company, a.location].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="row space-between wrap">
              <span className="small muted">Master CV match</span>
              <MatchBar value={a.masterMatch} />
            </div>
            <div className="row wrap">
              <Link to={`/applications/${a.id}/analysis`} className="btn btn-soft btn-sm">Open analysis</Link>
              {a.jobUrl && <a href={a.jobUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">Original post ↗</a>}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
