import type { ReactNode } from "react";
import type { Education, MasterCv, Project, Role, SkillGroup } from "../types";

/** Form for every field of the master CV. List fields are edited one item per line. */
export default function MasterEditor({ cv, onChange }: { cv: MasterCv; onChange: (cv: MasterCv) => void }) {
  const set = <K extends keyof MasterCv>(key: K, value: MasterCv[K]) => onChange({ ...cv, [key]: value });
  const setHeader = (key: keyof MasterCv["header"], value: string | string[]) =>
    set("header", { ...cv.header, [key]: value });

  return (
    <div className="editor">
      <Group title="Contact details">
        <div className="grid-2">
          <Field label="Full name" value={cv.header.fullName} onChange={(v) => setHeader("fullName", v)} />
          <Field label="Headline" value={cv.header.headline} onChange={(v) => setHeader("headline", v)} placeholder="e.g. Engineering Manager" />
          <Field label="Email" value={cv.header.email} onChange={(v) => setHeader("email", v)} />
          <Field label="Phone" value={cv.header.phone} onChange={(v) => setHeader("phone", v)} />
          <Field label="Location" value={cv.header.location} onChange={(v) => setHeader("location", v)} />
        </div>
        <Lines label="Links (one per line)" value={cv.header.links} onChange={(v) => setHeader("links", v)} />
      </Group>

      <Group title="Summary">
        <label className="field">
          <span className="sr-only">Summary</span>
          <textarea rows={4} value={cv.summary} onChange={(e) => set("summary", e.target.value)} />
        </label>
      </Group>

      <ListEditor<Role>
        title="Experience" addLabel="Add role" items={cv.experience} onChange={(v) => set("experience", v)}
        empty={{ title: "", company: "", location: "", startDate: "", endDate: "", bullets: [] }}
        itemLabel={(r) => [r.title, r.company].filter(Boolean).join(" · ") || "New role"}
        render={(r, update) => (
          <>
            <div className="grid-2">
              <Field label="Title" value={r.title} onChange={(v) => update({ ...r, title: v })} />
              <Field label="Company" value={r.company} onChange={(v) => update({ ...r, company: v })} />
              <Field label="Start" value={r.startDate} onChange={(v) => update({ ...r, startDate: v })} placeholder="e.g. Jan 2022" />
              <Field label="End" value={r.endDate} onChange={(v) => update({ ...r, endDate: v })} placeholder="e.g. Present" />
              <Field label="Location" value={r.location} onChange={(v) => update({ ...r, location: v })} />
            </div>
            <Lines label="Bullets: everything you did, one per line" value={r.bullets} onChange={(v) => update({ ...r, bullets: v })} rows={6} />
          </>
        )}
      />

      <ListEditor<SkillGroup>
        title="Skills" addLabel="Add skill group" items={cv.skills} onChange={(v) => set("skills", v)}
        empty={{ category: "", items: [] }}
        itemLabel={(g) => g.category || "Skill group"}
        render={(g, update) => (
          <div className="grid-2">
            <Field label="Category" value={g.category} onChange={(v) => update({ ...g, category: v })} />
            <Field label="Skills (comma separated)" value={g.items.join(", ")}
              onChange={(v) => update({ ...g, items: v.split(",").map((s) => s.trimStart()) })} />
          </div>
        )}
      />

      <ListEditor<Project>
        title="Projects" addLabel="Add project" items={cv.projects} onChange={(v) => set("projects", v)}
        empty={{ name: "", description: "", bullets: [] }}
        itemLabel={(p) => p.name || "Project"}
        render={(p, update) => (
          <>
            <Field label="Name" value={p.name} onChange={(v) => update({ ...p, name: v })} />
            <Field label="Description" value={p.description} onChange={(v) => update({ ...p, description: v })} />
            <Lines label="Bullets (one per line)" value={p.bullets} onChange={(v) => update({ ...p, bullets: v })} />
          </>
        )}
      />

      <ListEditor<Education>
        title="Education" addLabel="Add education" items={cv.education} onChange={(v) => set("education", v)}
        empty={{ degree: "", institution: "", location: "", startDate: "", endDate: "", details: [] }}
        itemLabel={(e) => [e.degree, e.institution].filter(Boolean).join(" · ") || "Education"}
        render={(e, update) => (
          <>
            <div className="grid-2">
              <Field label="Degree" value={e.degree} onChange={(v) => update({ ...e, degree: v })} />
              <Field label="Institution" value={e.institution} onChange={(v) => update({ ...e, institution: v })} />
              <Field label="Start" value={e.startDate} onChange={(v) => update({ ...e, startDate: v })} />
              <Field label="End" value={e.endDate} onChange={(v) => update({ ...e, endDate: v })} />
            </div>
            <Lines label="Details (one per line)" value={e.details} onChange={(v) => update({ ...e, details: v })} rows={2} />
          </>
        )}
      />

      <Group title="Certifications and languages">
        <Lines label="Certifications (one per line)" value={cv.certifications} onChange={(v) => set("certifications", v)} />
        <Lines label="Languages (one per line)" value={cv.languages} onChange={(v) => set("languages", v)} />
      </Group>
    </div>
  );
}

/** Removes blank lines and items left over from editing. */
export function cleanMaster(cv: MasterCv): MasterCv {
  const lines = (xs: string[]) => xs.map((s) => s.trim()).filter(Boolean);
  return {
    ...cv,
    header: { ...cv.header, links: lines(cv.header.links) },
    experience: cv.experience.map((r) => ({ ...r, bullets: lines(r.bullets) })),
    skills: cv.skills.map((g) => ({ ...g, items: lines(g.items) })).filter((g) => g.category.trim() || g.items.length),
    education: cv.education.map((e) => ({ ...e, details: lines(e.details) })),
    projects: cv.projects.map((p) => ({ ...p, bullets: lines(p.bullets) })),
    certifications: lines(cv.certifications),
    languages: lines(cv.languages),
  };
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="card editor-group">
      <legend className="h3">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ label, value, onChange, placeholder }:
  { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Lines({ label, value, onChange, rows = 3 }:
  { label: string; value: string[]; onChange: (v: string[]) => void; rows?: number }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <textarea rows={rows} value={value.join("\n")} onChange={(e) => onChange(e.target.value.split("\n"))} />
    </label>
  );
}

function ListEditor<T>({ title, addLabel, items, onChange, empty, render, itemLabel }: {
  title: string; addLabel: string; items: T[]; onChange: (items: T[]) => void; empty: T;
  render: (item: T, update: (item: T) => void) => ReactNode; itemLabel: (item: T) => string;
}) {
  const update = (i: number, item: T) => onChange(items.map((x, j) => (j === i ? item : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <fieldset className="card editor-group">
      <legend className="h3">{title}</legend>
      {items.map((item, i) => (
        <div className="list-item" key={i}>
          <div className="list-item-head">
            <span className="strong">{itemLabel(item)}</span>
            <span className="grow" />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${itemLabel(item)} up`}>↑</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Move ${itemLabel(item)} down`}>↓</button>
            <button type="button" className="btn btn-sm btn-ghost danger" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
          {render(item, (v) => update(i, v))}
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => onChange([...items, structuredClone(empty)])}>+ {addLabel}</button>
    </fieldset>
  );
}
