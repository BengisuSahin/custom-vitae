import { useEffect, useState } from "react";
import { api } from "../api/client";
import MasterEditor, { cleanMaster } from "../components/MasterEditor";
import { Alert, Working } from "../components/ui";
import { emptyMaster } from "../lib/cv";
import type { MasterCv, MasterDto } from "../types";

export default function MasterCvPage() {
  const [dto, setDto] = useState<MasterDto | null>(null);
  const [cv, setCv] = useState<MasterCv>(emptyMaster());
  const [saved, setSaved] = useState("");
  const [importText, setImportText] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [imported, setImported] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "import">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    api.getMaster().then((m) => {
      setDto(m);
      setCv(m.cv);
      setSaved(JSON.stringify(m.cv));
      if (m.legacyText) { setImportText(m.legacyText); setShowImport(true); }
      else if (!m.cv.header.fullName && m.stats.roles === 0) setShowImport(true);
    }).catch((e) => setError(e.message));
  }, []);

  const dirty = JSON.stringify(cv) !== saved;

  const save = async () => {
    setBusy("save"); setError(""); setNotice("");
    try {
      const m = await api.saveMaster(cleanMaster(cv));
      setDto(m); setCv(m.cv); setSaved(JSON.stringify(m.cv)); setImported(false);
      setNotice("Master CV saved. New tailoring will use it; sent versions stay as they were.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  const runImport = async () => {
    setBusy("import"); setError(""); setNotice("");
    try {
      setCv(await api.importMaster(importText));
      setImported(true); setShowImport(false);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };

  return (
    <div className="stack-lg narrow">
      <div className="page-head">
        <div className="stack-xs">
          <div className="row wrap">
            <h1>Master CV</h1>
            <span className="badge-coral">Source of truth</span>
          </div>
          <p className="lead">
            Everything you have done, in one place. Tailored versions only select, reorder and rephrase
            from here, so keep it complete rather than short.
          </p>
        </div>
        {!showImport && (
          <button className="btn" onClick={() => setShowImport(true)}>Import from text</button>
        )}
      </div>

      {dto && (
        <div className="mini-stats mini-stats-light">
          <div className="mini-stat"><span className="mini-stat-value">{cv.experience.length}</span><span className="mini-stat-label">Roles</span></div>
          <div className="mini-stat"><span className="mini-stat-value">{cv.experience.reduce((s, r) => s + r.bullets.filter((b) => b.trim()).length, 0)}</span><span className="mini-stat-label">Bullets</span></div>
          <div className="mini-stat"><span className="mini-stat-value">{cv.skills.reduce((s, g) => s + g.items.filter((i) => i.trim()).length, 0)}</span><span className="mini-stat-label">Skills</span></div>
        </div>
      )}

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {imported && <Alert tone="info">Imported. Check every section below, then save. Nothing is saved yet.</Alert>}

      {showImport && (
        <section className="card stack-sm" aria-labelledby="import-h">
          <h2 id="import-h" className="h2">Import from text</h2>
          {dto?.legacyText ? (
            <p className="muted">We kept the profile text from the earlier version of the app. Import it to fill in the form below.</p>
          ) : (
            <p className="muted">Paste your current CV or LinkedIn profile. Custom Vitae copies it into the form without changing your wording.</p>
          )}
          <label className="field">
            <span className="field-label">CV text</span>
            <textarea rows={12} value={importText} onChange={(e) => setImportText(e.target.value)}
              placeholder="Name, contact details, every role with dates and what you did, education, skills…" />
          </label>
          {busy === "import" && <Working>Reading your CV. This takes about 20–40 seconds…</Working>}
          <div className="row wrap">
            <button className="btn btn-primary" onClick={runImport} disabled={!importText.trim() || !!busy}>
              {busy === "import" ? "Importing…" : "Import with AI"}
            </button>
            <button className="btn btn-ghost" onClick={() => setShowImport(false)} disabled={!!busy}>Fill in by hand</button>
          </div>
        </section>
      )}

      <MasterEditor cv={cv} onChange={setCv} />

      <div className="save-bar">
        <span className="muted small">
          {dirty ? "Unsaved changes" : dto?.updatedAt ? `Saved ${new Date(dto.updatedAt).toLocaleString()}` : "Not saved yet"}
        </span>
        <button className="btn btn-primary" onClick={save} disabled={!dirty || !!busy}>
          {busy === "save" ? "Saving…" : "Save master CV"}
        </button>
      </div>
    </div>
  );
}
