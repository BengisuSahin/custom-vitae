export type Status = "DRAFT" | "APPLIED" | "INTERVIEW" | "OFFER" | "REJECTED";
export const STATUSES: Status[] = ["DRAFT", "APPLIED", "INTERVIEW", "OFFER", "REJECTED"];

export interface Header {
  fullName: string; headline: string; email: string; phone: string; location: string; links: string[];
}
export interface Role {
  title: string; company: string; location: string; startDate: string; endDate: string; bullets: string[];
}
export interface SkillGroup { category: string; items: string[] }
export interface Education {
  degree: string; institution: string; location: string; startDate: string; endDate: string; details: string[];
}
export interface Project { name: string; description: string; bullets: string[] }

export interface MasterCv {
  header: Header;
  summary: string;
  experience: Role[];
  skills: SkillGroup[];
  education: Education[];
  projects: Project[];
  certifications: string[];
  languages: string[];
}

export type Kind = "UNCHANGED" | "REPHRASE" | "CONFIRM" | "MANUAL";
export type Decision = "PENDING" | "ACCEPTED" | "REJECTED";

export interface Item {
  id: string; original: string; suggested: string; kind: Kind; reason: string;
  scoreGain: number; requirementIds: string[]; decision: Decision | null;
}
export interface RoleBlock {
  title: string; company: string; location: string; startDate: string; endDate: string; bullets: Item[];
}
export interface VersionContent {
  header: Header;
  summary: Item;
  experience: RoleBlock[];
  skills: SkillGroup[];
  skillsReordered: boolean;
  education: Education[];
  projects: Project[];
  certifications: string[];
  languages: string[];
  hiddenSections: string[];
  baseScore: number;
}

export interface Requirement {
  id: string; text: string; importance: "MUST" | "NICE"; coverage: "STRONG" | "PARTIAL" | "GAP"; evidence: string;
}
export interface Keyword { label: string; inCvWording: boolean }
export interface JobAnalysis {
  company: string; role: string; location: string; workMode: string; seniority: string;
  requirements: Requirement[]; keywords: Keyword[];
  masterMatch: number; projectedMin: number; projectedMax: number;
}

export interface VersionSummary {
  id: number; versionNumber: number; note: string; baseLabel: string;
  createdAt: string; updatedAt: string; sentAt: string | null; score: number; pending: number;
}
export interface VersionDto extends Omit<VersionSummary, "pending"> {
  applicationId: number; content: VersionContent;
}

export interface ApplicationSummary {
  id: number; company: string; role: string; location: string; status: Status;
  createdAt: string; updatedAt: string; analyzed: boolean; masterMatch: number | null;
  versionCount: number; latest: VersionSummary | null; jobUrl: string | null;
}
export interface ApplicationDetail {
  id: number; company: string; role: string; location: string; workMode: string; seniority: string;
  jobUrl: string | null; jobPostText: string; status: Status; createdAt: string; updatedAt: string;
  analysis: JobAnalysis | null; masterSnapshot: MasterCv | null; versions: VersionSummary[];
}
export interface Overview {
  applications: ApplicationSummary[]; masterUpdatedAt: string | null; sentBeforeMasterChange: number;
}
export interface MasterDto {
  cv: MasterCv; updatedAt: string | null; legacyText: string | null;
  stats: { roles: number; bullets: number; skills: number };
}

export interface User { id: number; email: string; name: string; createdAt: string }
