import { useState, type ReactNode } from "react";
import { finalText, isPending } from "../lib/cv";
import type { Item, MasterCv, VersionContent } from "../types";

/**
 * The CV page. With `review` it shows each AI suggestion inline (accept / keep original / undo / edit);
 * without it, the final CV exactly as it would be sent.
 */
export default function CvPaper(props:
  | { cv: MasterCv; review?: undefined }
  | { content: VersionContent; review: ReviewHandlers | null }) {
  if ("cv" in props) return <FinalPaper cv={props.cv} />;
  return <ReviewPaper content={props.content} review={props.review} />;
}

export interface ReviewHandlers {
  accept: (id: string) => void;
  reject: (id: string) => void;
  undo: (id: string) => void;
  edit: (id: string, text: string) => void;
}

/* ---------- final (print) ---------- */

function FinalPaper({ cv }: { cv: MasterCv }) {
  return (
    <article className="paper">
      <PaperHeader cv={cv} />
      {cv.summary && <Section title="Summary"><p>{cv.summary}</p></Section>}
      {cv.experience.length > 0 && (
        <Section title="Experience">
          {cv.experience.map((r, i) => (
            <div className="paper-role" key={i}>
              <RoleHead r={r} />
              {r.bullets.map((b, j) => <Bullet key={j}>{b}</Bullet>)}
            </div>
          ))}
        </Section>
      )}
      <Rest cv={cv} reordered={false} />
    </article>
  );
}

/* ---------- review ---------- */

function ReviewPaper({ content, review }: { content: VersionContent; review: ReviewHandlers | null }) {
  const hidden = new Set(content.hiddenSections ?? []);
  const cv: MasterCv = {
    header: content.header, summary: "", experience: [],
    skills: hidden.has("skills") ? [] : content.skills,
    education: hidden.has("education") ? [] : content.education,
    projects: hidden.has("projects") ? [] : content.projects,
    certifications: hidden.has("certifications") ? [] : content.certifications,
    languages: hidden.has("languages") ? [] : content.languages,
  };
  const summaryShown = !hidden.has("summary") && (review ? hasAnyText(content.summary) : finalText(content.summary));
  return (
    <article className="paper">
      <PaperHeader cv={cv} />
      {summaryShown && (
        <Section title="Summary">
          <ItemView item={content.summary} review={review} as="p" />
        </Section>
      )}
      {!hidden.has("experience") && content.experience.length > 0 && (
        <Section title="Experience">
          {content.experience.map((r, i) => (
            <div className="paper-role" key={i}>
              <RoleHead r={r} />
              {r.bullets.filter((b) => review ? hasAnyText(b) : finalText(b)).map((b) => (
                <Bullet key={b.id}><ItemView item={b} review={review} as="span" /></Bullet>
              ))}
            </div>
          ))}
        </Section>
      )}
      <Rest cv={cv} reordered={content.skillsReordered} />
    </article>
  );
}

const hasAnyText = (i: Item) => !!(i.original?.trim() || i.suggested?.trim());

function ItemView({ item, review, as }: { item: Item; review: ReviewHandlers | null; as: "p" | "span" }) {
  const [editing, setEditing] = useState<string | null>(null);
  const Tag = as;
  const text = finalText(item);

  if (!review) return text ? <Tag className="paper-text">{text}</Tag> : null;

  if (editing !== null) {
    return (
      <form className="item-edit" onSubmit={(e) => { e.preventDefault(); review.edit(item.id, editing); setEditing(null); }}>
        <label className="sr-only" htmlFor={`edit-${item.id}`}>Edit text</label>
        <textarea id={`edit-${item.id}`} rows={3} value={editing} onChange={(e) => setEditing(e.target.value)} autoFocus />
        <div className="item-actions">
          <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>Cancel</button>
          <button className="btn btn-sm btn-primary">Save</button>
        </div>
      </form>
    );
  }

  if (isPending(item)) {
    return (
      <div className="suggestion">
        {item.original && <span className="sugg-old">{item.original}</span>}
        <span className="sugg-new">{item.suggested}</span>
        <div className="item-actions">
          <span className={`tag ${item.kind === "CONFIRM" ? "tag-confirm" : "tag-rephrase"}`}>
            {item.kind === "CONFIRM" ? "Confirm first" : "Rephrase"}
          </span>
          <span className="sugg-why">{item.reason}</span>
          <span className="grow" />
          <button type="button" className="btn btn-sm" onClick={() => review.reject(item.id)}>
            {item.original ? "Keep original" : "Leave out"}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => review.accept(item.id)}>Accept</button>
        </div>
      </div>
    );
  }

  const changed = item.kind !== "UNCHANGED" && item.decision !== "PENDING";
  return (
    <span className="item-row">
      {text ? <Tag className="paper-text item-text">{text}</Tag> : <span className="muted item-text">(left out)</span>}
      <span className="item-tools">
        {changed && item.kind !== "MANUAL" && (
          <button type="button" className="link-btn" onClick={() => review.undo(item.id)}>Undo</button>
        )}
        <button type="button" className="link-btn" onClick={() => setEditing(text ?? item.suggested ?? "")}
          aria-label={`Edit: ${(text ?? "").slice(0, 40)}`}>Edit</button>
      </span>
    </span>
  );
}

/* ---------- shared pieces ---------- */

function PaperHeader({ cv }: { cv: MasterCv }) {
  const h = cv.header;
  const line = [h.headline, h.location, h.email, h.phone, ...(h.links ?? [])].filter(Boolean);
  return (
    <div className="paper-head">
      <span className="paper-name">{h.fullName || "Your name"}</span>
      {line.length > 0 && <span className="paper-contact">{line.join(" · ")}</span>}
    </div>
  );
}

function Section({ title, children, badge }: { title: string; children: ReactNode; badge?: string }) {
  return (
    <section className="paper-section">
      <div className="paper-section-head">
        <h3>{title}</h3>
        {badge && <span className="badge-mint">{badge}</span>}
      </div>
      {children}
    </section>
  );
}

function RoleHead({ r }: { r: { title: string; company: string; location: string; startDate: string; endDate: string } }) {
  const dates = [r.startDate, r.endDate].filter(Boolean).join(" – ");
  return (
    <div className="paper-role-head">
      <span className="paper-role-title">{[r.title, r.company].filter(Boolean).join(" · ")}</span>
      <span className="paper-dates">{[r.location, dates].filter(Boolean).join(" · ")}</span>
    </div>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return <div className="paper-bullet"><span className="paper-dot" aria-hidden="true" /><div className="paper-bullet-body">{children}</div></div>;
}

function Rest({ cv, reordered }: { cv: MasterCv; reordered: boolean }) {
  const skillLine = cv.skills.length === 1 && !cv.skills[0].category;
  return (
    <>
      {cv.skills.length > 0 && (
        <Section title="Skills" badge={reordered ? "Reordered for this job" : undefined}>
          {skillLine ? <p>{cv.skills[0].items.join(" · ")}</p> : cv.skills.map((g, i) => (
            <p key={i}>{g.category && <strong>{g.category}: </strong>}{g.items.join(" · ")}</p>
          ))}
        </Section>
      )}
      {cv.projects.length > 0 && (
        <Section title="Projects">
          {cv.projects.map((p, i) => (
            <div className="paper-role" key={i}>
              <span className="paper-role-title">{p.name}</span>
              {p.description && <p>{p.description}</p>}
              {p.bullets.map((b, j) => <Bullet key={j}>{b}</Bullet>)}
            </div>
          ))}
        </Section>
      )}
      {cv.education.length > 0 && (
        <Section title="Education">
          {cv.education.map((e, i) => (
            <div className="paper-role" key={i}>
              <RoleHead r={{ title: e.degree, company: e.institution, location: e.location, startDate: e.startDate, endDate: e.endDate }} />
              {e.details.map((d, j) => <Bullet key={j}>{d}</Bullet>)}
            </div>
          ))}
        </Section>
      )}
      {cv.certifications.length > 0 && (
        <Section title="Certifications">{cv.certifications.map((c, i) => <Bullet key={i}>{c}</Bullet>)}</Section>
      )}
      {cv.languages.length > 0 && <Section title="Languages"><p>{cv.languages.join(" · ")}</p></Section>}
    </>
  );
}
