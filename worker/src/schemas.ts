import { z } from "zod";

/*
 * Shapes the AI must return (structured outputs). They mirror frontend/src/types.ts.
 * Descriptions are part of the prompt: they tell Claude what each field means.
 */

const Header = z.object({
  fullName: z.string(), headline: z.string(), email: z.string(), phone: z.string(),
  location: z.string(), links: z.array(z.string()),
});
const Role = z.object({
  title: z.string(), company: z.string(), location: z.string(),
  startDate: z.string(), endDate: z.string(), bullets: z.array(z.string()),
});
export const SkillGroup = z.object({ category: z.string(), items: z.array(z.string()) });
const Education = z.object({
  degree: z.string(), institution: z.string(), location: z.string(),
  startDate: z.string(), endDate: z.string(), details: z.array(z.string()),
});
const Project = z.object({ name: z.string(), description: z.string(), bullets: z.array(z.string()) });

export const MasterCvSchema = z.object({
  header: Header,
  summary: z.string(),
  experience: z.array(Role),
  skills: z.array(SkillGroup),
  education: z.array(Education),
  projects: z.array(Project),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
});

export const JobAnalysisSchema = z.object({
  company: z.string().describe("Company name as written in the job post, or empty string"),
  role: z.string().describe("Job title as written in the job post, or empty string"),
  location: z.string().describe("City/country of the job, or empty string"),
  workMode: z.string().describe("Remote, Hybrid or On-site if stated, else empty string"),
  seniority: z.string().describe("Seniority level, e.g. Senior, Lead, Director, or empty string"),
  requirements: z.array(z.object({
    id: z.string().describe("Short id like r1, r2"),
    text: z.string(),
    importance: z.enum(["MUST", "NICE"]),
    coverage: z.enum(["STRONG", "PARTIAL", "GAP"])
      .describe("STRONG: clearly shown in the CV. PARTIAL: implied or worded differently. GAP: not shown at all"),
    evidence: z.string().describe("One sentence citing what in the CV supports this, or what is missing"),
  })).describe("The job's requirements, must-haves first, 4-10 items, each phrased briefly"),
  keywords: z.array(z.object({
    label: z.string(),
    inCvWording: z.boolean()
      .describe("true if the CV already uses this wording; false if the experience is there but phrased differently or missing"),
  })).describe("8-14 keywords an applicant tracking system would look for"),
  masterMatch: z.number().int().describe("0-100: how well the master CV as written matches this job"),
  projectedMin: z.number().int().describe("0-100: lowest realistic match after truthful tailoring"),
  projectedMax: z.number().int().describe("0-100: highest realistic match after truthful tailoring"),
});

const Suggestion = z.object({
  original: z.string().describe("The exact text from the base CV this item is based on"),
  suggested: z.string().describe("The proposed text. Same as original when kind is UNCHANGED"),
  kind: z.enum(["UNCHANGED", "REPHRASE", "CONFIRM"]).describe(
    "UNCHANGED: keep as is. REPHRASE: same facts, better wording. CONFIRM: the new wording states something the base only implies; the user must confirm it is true"),
  reason: z.string().describe("One short sentence: why this change helps for this job. Empty for UNCHANGED"),
  scoreGain: z.number().int().describe("0-8: estimated match points gained if accepted. 0 for UNCHANGED"),
  requirementIds: z.array(z.string()).describe("Ids of the job requirements this item helps cover, e.g. [\"r2\"]"),
});

export const TailorOutputSchema = z.object({
  summary: Suggestion,
  roles: z.array(z.object({
    sourceIndex: z.number().int().describe("0-based index of the role in the base CV's experience list"),
    bullets: z.array(Suggestion).describe("Bullets to show for this role, most relevant first. Drop irrelevant ones."),
  })).describe("One entry per base role, in base order, with the bullets to show for it."),
  skills: z.array(SkillGroup).describe("Skill groups reordered (and trimmed) for this job. Only skills from the base CV."),
  baseScore: z.number().int().describe("0-100: how well the base CV, unchanged, matches the job"),
});

export type TailorOutput = z.infer<typeof TailorOutputSchema>;
export type TailorSuggestion = TailorOutput["summary"];
