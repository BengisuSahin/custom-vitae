import type {
  ApplicationSummary, Item, MasterCv, Requirement, VersionContent,
} from "../types";

/* ---------- items (mirrors VersionContent.java) ---------- */

export const isSuggestion = (i: Item) => i.kind === "REPHRASE" || i.kind === "CONFIRM";
export const isPending = (i: Item) => isSuggestion(i) && (!i.decision || i.decision === "PENDING");
export const isAccepted = (i: Item) => i.kind === "MANUAL" || (isSuggestion(i) && i.decision === "ACCEPTED");

/** Text shown on the CV, or null when the item is dropped. */
export function finalText(i: Item): string | null {
  const orig = i.original ?? "";
  const sugg = i.suggested ?? "";
  const useSuggestion = i.kind === "UNCHANGED" || i.kind === "MANUAL" || i.decision === "ACCEPTED";
  const text = useSuggestion ? (sugg.trim() ? sugg : orig) : orig;
  return text.trim() ? text : null;
}

export function allItems(c: VersionContent): Item[] {
  return [c.summary, ...c.experience.flatMap((r) => r.bullets)].filter(Boolean);
}

export function score(c: VersionContent): number {
  const gained = allItems(c).filter(isAccepted).reduce((s, i) => s + (i.scoreGain || 0), 0);
  return Math.max(0, Math.min(100, c.baseScore + gained));
}

export const pendingCount = (c: VersionContent) => allItems(c).filter(isPending).length;

/** Returns a copy of the content with one item replaced. */
export function updateItem(c: VersionContent, id: string, fn: (i: Item) => Item): VersionContent {
  return {
    ...c,
    summary: c.summary.id === id ? fn(c.summary) : c.summary,
    experience: c.experience.map((r) => ({ ...r, bullets: r.bullets.map((b) => (b.id === id ? fn(b) : b)) })),
  };
}

export function acceptAll(c: VersionContent): VersionContent {
  const accept = (i: Item): Item => (isPending(i) ? { ...i, decision: "ACCEPTED" } : i);
  return { ...c, summary: accept(c.summary), experience: c.experience.map((r) => ({ ...r, bullets: r.bullets.map(accept) })) };
}

export const SECTIONS: { key: string; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "experience", label: "Experience" },
  { key: "skills", label: "Skills" },
  { key: "projects", label: "Projects" },
  { key: "education", label: "Education" },
  { key: "certifications", label: "Certifications" },
  { key: "languages", label: "Languages" },
];

/** The CV as it would be sent: accepted suggestions applied, hidden sections removed. */
export function toFinalCv(c: VersionContent): MasterCv {
  const hidden = new Set(c.hiddenSections ?? []);
  return {
    header: c.header,
    summary: hidden.has("summary") ? "" : finalText(c.summary) ?? "",
    experience: hidden.has("experience") ? [] : c.experience.map((r) => ({
      title: r.title, company: r.company, location: r.location, startDate: r.startDate, endDate: r.endDate,
      bullets: r.bullets.map(finalText).filter((t): t is string => t !== null),
    })),
    skills: hidden.has("skills") ? [] : c.skills,
    education: hidden.has("education") ? [] : c.education,
    projects: hidden.has("projects") ? [] : c.projects,
    certifications: hidden.has("certifications") ? [] : c.certifications,
    languages: hidden.has("languages") ? [] : c.languages,
  };
}

/* ---------- requirements ---------- */

export type ReqState = "covered" | "partial" | "gap";

/** STRONG stays covered; a PARTIAL or GAP becomes covered once a linked suggestion is accepted. */
export function requirementState(r: Requirement, c: VersionContent | null): ReqState {
  if (r.coverage === "STRONG") return "covered";
  if (c && allItems(c).some((i) => isAccepted(i) && i.requirementIds?.includes(r.id))) return "covered";
  return r.coverage === "PARTIAL" ? "partial" : "gap";
}

/* ---------- compare two CVs ---------- */

export type ChangeKind = "Reworded" | "Added" | "Removed" | "Reordered";
export interface Change { kind: ChangeKind; where: string; before: string; after: string }

const norm = (s: string) => s.trim().replace(/\s+/g, " ");
const roleKey = (r: { company: string; title: string }) => `${norm(r.company)}|${norm(r.title)}`;
const roleLabel = (r: { company: string; title: string }) => [r.title, r.company].filter(Boolean).join(" · ");

export function diffCv(a: MasterCv, b: MasterCv): Change[] {
  const out: Change[] = [];

  const sa = norm(a.summary), sb = norm(b.summary);
  if (sa !== sb) {
    if (!sa) out.push({ kind: "Added", where: "Summary", before: "(not present)", after: b.summary });
    else if (!sb) out.push({ kind: "Removed", where: "Summary", before: a.summary, after: "Not included in this version" });
    else out.push({ kind: "Reworded", where: "Summary", before: a.summary, after: b.summary });
  }

  const keysA = a.experience.map(roleKey), keysB = b.experience.map(roleKey);
  const commonA = keysA.filter((k) => keysB.includes(k)), commonB = keysB.filter((k) => keysA.includes(k));
  if (commonA.join("\n") !== commonB.join("\n")) {
    out.push({ kind: "Reordered", where: "Experience",
      before: a.experience.map(roleLabel).join(" → "), after: b.experience.map(roleLabel).join(" → ") });
  }
  b.experience.forEach((r) => {
    if (!keysA.includes(roleKey(r))) out.push({ kind: "Added", where: `Experience · ${roleLabel(r)}`, before: "(not present)", after: r.bullets.join(" / ") });
  });
  a.experience.forEach((r) => {
    if (!keysB.includes(roleKey(r))) out.push({ kind: "Removed", where: `Experience · ${roleLabel(r)}`, before: r.bullets.join(" / "), after: "Not included in this version" });
  });
  a.experience.forEach((ra) => {
    const rb = b.experience.find((x) => roleKey(x) === roleKey(ra));
    if (rb) out.push(...diffList(ra.bullets, rb.bullets, `Experience · ${ra.company || ra.title}`));
  });

  const flatA = a.skills.flatMap((g) => g.items), flatB = b.skills.flatMap((g) => g.items);
  const setA = new Set(flatA.map(norm)), setB = new Set(flatB.map(norm));
  const addedSkills = flatB.filter((s) => !setA.has(norm(s)));
  const removedSkills = flatA.filter((s) => !setB.has(norm(s)));
  if (addedSkills.length) out.push({ kind: "Added", where: "Skills", before: "(not present)", after: addedSkills.join(" · ") });
  if (removedSkills.length) out.push({ kind: "Removed", where: "Skills", before: removedSkills.join(" · "), after: "Not included in this version" });
  if (!addedSkills.length && !removedSkills.length && flatA.map(norm).join("|") !== flatB.map(norm).join("|")) {
    out.push({ kind: "Reordered", where: "Skills", before: flatA.join(" · "), after: flatB.join(" · ") });
  }

  const sections: [string, number, number][] = [
    ["Projects", a.projects.length, b.projects.length],
    ["Education", a.education.length, b.education.length],
    ["Certifications", a.certifications.length, b.certifications.length],
    ["Languages", a.languages.length, b.languages.length],
  ];
  for (const [name, na, nb] of sections) {
    if (na > 0 && nb === 0) out.push({ kind: "Removed", where: name, before: `${name} section (${na} ${na === 1 ? "entry" : "entries"})`, after: "Not included in this version" });
    if (na === 0 && nb > 0) out.push({ kind: "Added", where: name, before: "(not present)", after: `${name} section (${nb} ${nb === 1 ? "entry" : "entries"})` });
  }
  return out;
}

function diffList(a: string[], b: string[], where: string): Change[] {
  const out: Change[] = [];
  const setA = new Set(a.map(norm)), setB = new Set(b.map(norm));
  const removed = a.filter((x) => !setB.has(norm(x)));
  const added = b.filter((x) => !setA.has(norm(x)));
  const pairs = Math.min(removed.length, added.length);
  for (let i = 0; i < pairs; i++) {
    out.push({ kind: "Reworded", where: `${where}, bullet ${b.indexOf(added[i]) + 1}`, before: removed[i], after: added[i] });
  }
  added.slice(pairs).forEach((x) => out.push({ kind: "Added", where: `${where}, bullet ${b.indexOf(x) + 1}`, before: "(not present)", after: x }));
  removed.slice(pairs).forEach((x) => out.push({ kind: "Removed", where, before: x, after: "Not included in this version" }));
  if (!added.length && !removed.length && a.map(norm).join("|") !== b.map(norm).join("|")) {
    out.push({ kind: "Reordered", where: `${where}, bullets`, before: a.join(" / "), after: b.join(" / ") });
  }
  return out;
}

/* ---------- misc ---------- */

export function emptyMaster(): MasterCv {
  return {
    header: { fullName: "", headline: "", email: "", phone: "", location: "", links: [] },
    summary: "", experience: [], skills: [], education: [], projects: [], certifications: [], languages: [],
  };
}

/** Where "Open" goes for an application: analysis, the draft editor, or the version history. */
export function appLink(a: ApplicationSummary): string {
  if (!a.latest) return `/applications/${a.id}/analysis`;
  if (!a.latest.sentAt) return `/versions/${a.latest.id}/edit`;
  return `/applications/${a.id}/versions`;
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function relative(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "1 week ago";
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "1 month ago";
  return `${Math.floor(days / 30)} months ago`;
}
