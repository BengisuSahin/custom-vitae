import type {
  Item, JobAnalysis, MasterCv, Requirement, RoleBlock, SkillGroup, VersionContent,
} from "../../frontend/src/types";
import { emptyMaster } from "../../frontend/src/lib/cv";
import type { TailorOutput, TailorSuggestion } from "./schemas";

// Score, final text and pending counts live in frontend/src/lib/cv.ts and are shared with the UI.
export { pendingCount, score, toFinalCv } from "../../frontend/src/lib/cv";

const s = (v: unknown) => (typeof v === "string" ? v : "");
const l = <T>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? [...v] : []);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

/* ---------- master CV ---------- */

/** Fills in missing fields so callers never null-check. */
export function normalizeMaster(cv: Partial<MasterCv> | null | undefined): MasterCv {
  if (!cv) return emptyMaster();
  const h = (cv.header ?? {}) as Partial<MasterCv["header"]>;
  return {
    header: {
      fullName: s(h.fullName), headline: s(h.headline), email: s(h.email),
      phone: s(h.phone), location: s(h.location), links: l(h.links),
    },
    summary: s(cv.summary),
    experience: l(cv.experience).map((r) => ({
      title: s(r.title), company: s(r.company), location: s(r.location),
      startDate: s(r.startDate), endDate: s(r.endDate), bullets: l(r.bullets),
    })),
    skills: l(cv.skills).map((g) => ({ category: s(g.category), items: l(g.items) })),
    education: l(cv.education).map((e) => ({
      degree: s(e.degree), institution: s(e.institution), location: s(e.location),
      startDate: s(e.startDate), endDate: s(e.endDate), details: l(e.details),
    })),
    projects: l(cv.projects).map((p) => ({ name: s(p.name), description: s(p.description), bullets: l(p.bullets) })),
    certifications: l(cv.certifications),
    languages: l(cv.languages),
  };
}

export const isBlankMaster = (cv: MasterCv) =>
  !cv.header.fullName.trim() && !cv.summary.trim() && cv.experience.length === 0;

export function masterStats(cv: MasterCv) {
  return {
    roles: cv.experience.length,
    bullets: cv.experience.reduce((n, r) => n + r.bullets.length, 0),
    skills: cv.skills.reduce((n, g) => n + g.items.length, 0),
  };
}

/* ---------- versions ---------- */

export const unchangedItem = (text: string): Item => ({
  id: "", original: text, suggested: text, kind: "UNCHANGED", reason: "", scoreGain: 0, requirementIds: [], decision: null,
});

function withItemId(item: Item, id: string): Item {
  const suggestion = item.kind === "REPHRASE" || item.kind === "CONFIRM";
  return {
    ...item,
    id,
    original: s(item.original),
    suggested: s(item.suggested),
    reason: s(item.reason),
    scoreGain: clamp(item.scoreGain, 0, 10),
    requirementIds: l(item.requirementIds),
    decision: suggestion && !item.decision ? "PENDING" : item.decision ?? null,
  };
}

/** Stable item ids (s, r0b0, r0b1, …) and default decisions. */
export function withIds(c: VersionContent): VersionContent {
  return {
    ...c,
    summary: withItemId(c.summary ?? unchangedItem(""), "s"),
    experience: l(c.experience).map((r, i) => ({ ...r, bullets: l(r.bullets).map((b, j) => withItemId(b, `r${i}b${j}`)) })),
    skills: l(c.skills),
    education: l(c.education),
    projects: l(c.projects),
    certifications: l(c.certifications),
    languages: l(c.languages),
    hiddenSections: l(c.hiddenSections),
    skillsReordered: !!c.skillsReordered,
    baseScore: clamp(c.baseScore, 0, 100),
  };
}

/** A version with no suggestions: the CV as-is. Used for data from older app versions. */
export function fromPlainCv(cv: MasterCv, baseScore: number): VersionContent {
  const n = normalizeMaster(cv);
  return withIds({
    header: n.header,
    summary: unchangedItem(n.summary),
    experience: n.experience.map((r) => ({ ...r, bullets: r.bullets.map(unchangedItem) })),
    skills: n.skills, skillsReordered: false, education: n.education, projects: n.projects,
    certifications: n.certifications, languages: n.languages, hiddenSections: [], baseScore,
  });
}

/** Reads stored version JSON. Versions from the older Java app (a plain CV) open as a version with no suggestions. */
export function parseContent(json: string): VersionContent {
  const node = JSON.parse(json);
  if (!node.summary || typeof node.summary === "string") {
    return fromPlainCv(node as MasterCv, Number(node?.insights?.matchScore) || 0);
  }
  return withIds(node as VersionContent);
}

/* ---------- AI output → version ---------- */

/** Turns the AI's suggestions into a version, checking each one against the base CV. */
export function assemble(baseCv: MasterCv, out: TailorOutput): VersionContent {
  const base = normalizeMaster(baseCv);

  const summary = toItem(out.summary, base.summary, new Set([base.summary]));

  // Every base role stays, in base order, so the CV has no unexplained gaps. The AI picks bullets.
  const choices = new Map<number, TailorOutput["roles"][number]>();
  for (const c of out.roles ?? []) {
    if (c && Number.isInteger(c.sourceIndex) && c.sourceIndex >= 0 && c.sourceIndex < base.experience.length && !choices.has(c.sourceIndex)) {
      choices.set(c.sourceIndex, c);
    }
  }
  const experience: RoleBlock[] = base.experience.map((r, i) => {
    const c = choices.get(i);
    const known = new Set(r.bullets);
    const bullets = !c || !c.bullets?.length
      ? r.bullets.map(unchangedItem)
      : c.bullets.map((sg) => toItem(sg, null, known));
    return { title: r.title, company: r.company, location: r.location, startDate: r.startDate, endDate: r.endDate, bullets };
  });

  const skills = filterSkills(out.skills, base.skills);
  const flat = (gs: SkillGroup[]) => gs.flatMap((g) => g.items).join("\u0000");

  return withIds({
    header: base.header, summary, experience, skills, skillsReordered: flat(skills) !== flat(base.skills),
    education: base.education, projects: base.projects, certifications: base.certifications,
    languages: base.languages, hiddenSections: [], baseScore: clamp(out.baseScore, 0, 100),
  });
}

/** One suggestion. Text that isn't in the base CV only appears if the user accepts it. */
function toItem(sg: TailorSuggestion | null | undefined, forcedOriginal: string | null, known: Set<string>): Item {
  if (!sg) return unchangedItem(forcedOriginal ?? "");
  const original = forcedOriginal ?? s(sg.original);
  const suggested = s(sg.suggested).trim() ? s(sg.suggested) : original;
  const requirementIds = l(sg.requirementIds);
  const scoreGain = clamp(sg.scoreGain, 0, 10);

  if (!known.has(original)) {
    return {
      id: "", original: "", suggested, kind: "CONFIRM",
      reason: s(sg.reason).trim() || "Not found word-for-word in your CV. Accept only if it's true.",
      scoreGain, requirementIds, decision: null,
    };
  }
  if (sg.kind === "UNCHANGED" || suggested === original) return unchangedItem(original);
  return {
    id: "", original, suggested, kind: sg.kind === "CONFIRM" ? "CONFIRM" : "REPHRASE",
    reason: s(sg.reason), scoreGain, requirementIds, decision: null,
  };
}

function filterSkills(proposed: SkillGroup[] | undefined, base: SkillGroup[]): SkillGroup[] {
  const allowed = new Set(base.flatMap((g) => g.items.map((i) => i.trim().toLowerCase())));
  const out = (proposed ?? [])
    .map((g) => ({ category: s(g?.category), items: l(g?.items).filter((i) => allowed.has(s(i).trim().toLowerCase())) }))
    .filter((g) => g.items.length > 0);
  return out.length ? out : base;
}

/* ---------- analysis ---------- */

/** Stable requirement ids (r1, r2, …) and sane scores. */
export function normalizeAnalysis(a: JobAnalysis): JobAnalysis {
  const requirements: Requirement[] = l(a.requirements).map((r, i) => ({
    id: `r${i + 1}`,
    text: s(r.text),
    importance: r.importance === "NICE" ? "NICE" : "MUST",
    coverage: r.coverage === "STRONG" || r.coverage === "PARTIAL" ? r.coverage : "GAP",
    evidence: s(r.evidence),
  }));
  const min = clamp(a.projectedMin, 0, 100);
  const max = clamp(Math.max(a.projectedMax, min), 0, 100);
  return {
    company: s(a.company), role: s(a.role), location: s(a.location), workMode: s(a.workMode), seniority: s(a.seniority),
    requirements, keywords: l(a.keywords), masterMatch: clamp(a.masterMatch, 0, 100), projectedMin: min, projectedMax: max,
  };
}

