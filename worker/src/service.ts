import type {
  ApplicationDetail, ApplicationSummary, JobAnalysis, MasterCv, MasterDto, Overview, Status,
  VersionContent, VersionDto, VersionSummary,
} from "../../frontend/src/types";
import { STATUSES } from "../../frontend/src/types";
import type { CvAi } from "./ai";
import {
  assemble, isBlankMaster, masterStats, normalizeAnalysis, normalizeMaster, parseContent, pendingCount, score,
  toFinalCv, withIds,
} from "./cvLogic";
import { Db, type AppRow, type VersionRow } from "./db";
import { badRequest, conflict, notFound, tooMany } from "./errors";

export interface Deps {
  db: Db;
  ai: CvAi;
  /** The signed-in user. Every read and write is limited to their data. */
  userId: number;
  /** AI requests allowed per user per day. */
  aiDailyLimit: number;
  fetchJobPost: (url: string) => Promise<string>;
}

const EARLIER = "your earlier CV";

export class Service {
  constructor(private d: Deps) {}

  /* ---------------- master CV ---------------- */

  async getMaster(): Promise<MasterDto> {
    const row = await this.d.db.getMaster(this.d.userId);
    const cv = normalizeMaster(row?.cv_json ? JSON.parse(row.cv_json) : null);
    const legacy = row?.legacy_text?.trim() && isBlankMaster(cv) ? row.legacy_text : null;
    return { cv, updatedAt: row?.cv_json ? row.updated_at : null, legacyText: legacy, stats: masterStats(cv) };
  }

  async saveMaster(cv: MasterCv): Promise<MasterDto> {
    await this.d.db.saveMaster(this.d.userId, JSON.stringify(normalizeMaster(cv)));
    return this.getMaster();
  }

  async importMaster(text: string): Promise<MasterCv> {
    if (!text?.trim()) throw badRequest("Paste your CV text first.");
    return normalizeMaster(await this.aiStep(() => this.d.ai.importMaster(text)));
  }

  private async currentMaster(): Promise<{ cv: MasterCv; updatedAt: string | null }> {
    const m = await this.getMaster();
    return { cv: m.cv, updatedAt: m.updatedAt };
  }

  private async requireMaster(): Promise<MasterCv> {
    const { cv } = await this.currentMaster();
    if (isBlankMaster(cv)) throw badRequest("Set up your master CV first: every tailored version is built from it.");
    return cv;
  }

  /* ---------------- reads ---------------- */

  async overview(): Promise<Overview> {
    const [apps, versions, master] = await Promise.all([this.d.db.listApps(this.d.userId), this.d.db.allVersions(this.d.userId), this.currentMaster()]);
    const byApp = new Map<number, VersionRow[]>();
    for (const v of versions) byApp.set(v.application_id, [...(byApp.get(v.application_id) ?? []), v]);
    const sentBefore = master.updatedAt
      ? versions.filter((v) => v.sent_at && v.sent_at < master.updatedAt!).length
      : 0;
    return {
      applications: apps.map((a) => this.toSummary(a, byApp.get(a.id) ?? [])),
      masterUpdatedAt: master.updatedAt,
      sentBeforeMasterChange: sentBefore,
    };
  }

  async getApplication(id: number): Promise<ApplicationDetail> {
    const app = await this.findApp(id);
    return this.toDetail(app, await this.d.db.versionsFor(id));
  }

  async getVersion(id: number): Promise<VersionDto> {
    return this.toDto(await this.findVersion(id));
  }

  /* ---------------- application lifecycle ---------------- */

  /** Reads the job post (text or link), analyses it against the master CV, and saves the application. */
  async analyze(req: { jobUrl?: string; jobPostText?: string }): Promise<ApplicationDetail> {
    const cv = await this.requireMaster();
    const url = (req?.jobUrl ?? "").trim();
    let text = (req?.jobPostText ?? "").trim();
    if (!text && !url) throw badRequest("Paste the job post or add a link to it.");
    if (!text) text = await this.d.fetchJobPost(url);

    const a = normalizeAnalysis(await this.aiStep(() => this.d.ai.analyze(cv, text)));
    const id = await this.d.db.insertApp(this.d.userId, {
      company: a.company || "Untitled company", role: a.role || "Untitled role", location: a.location,
      work_mode: a.workMode, seniority: a.seniority, job_url: url || null, job_post_text: text, status: "DRAFT",
      analysis_json: JSON.stringify(a), master_snapshot_json: JSON.stringify(cv),
    });
    return this.getApplication(id);
  }

  /** Re-runs the analysis (for applications made before analysis existed). */
  async reanalyze(id: number): Promise<ApplicationDetail> {
    const app = await this.findApp(id);
    const base = app.master_snapshot_json ? normalizeMaster(JSON.parse(app.master_snapshot_json)) : await this.requireMaster();
    const a = normalizeAnalysis(await this.aiStep(() => this.d.ai.analyze(base, app.job_post_text)));
    await this.d.db.updateApp(this.d.userId, id, {
      analysis_json: JSON.stringify(a), master_snapshot_json: JSON.stringify(base),
      company: app.company || a.company || "Untitled company", role: app.role || a.role || "Untitled role",
      location: app.location || a.location, work_mode: a.workMode, seniority: a.seniority,
    });
    return this.getApplication(id);
  }

  async updateApplication(id: number, req: { company?: string; role?: string; location?: string; status?: Status }) {
    await this.findApp(id);
    const fields: Partial<AppRow> = {};
    if (typeof req?.company === "string") fields.company = req.company;
    if (typeof req?.role === "string") fields.role = req.role;
    if (typeof req?.location === "string") fields.location = req.location;
    if (req?.status !== undefined) {
      if (!STATUSES.includes(req.status)) throw badRequest("Unknown status.");
      fields.status = req.status;
    }
    await this.d.db.updateApp(this.d.userId, id, fields);
    return this.getApplication(id);
  }

  async deleteApplication(id: number) {
    await this.findApp(id);
    await this.d.db.deleteApp(this.d.userId, id);
  }

  /* ---------------- versions ---------------- */

  /** Asks the AI for tailoring suggestions on top of the master snapshot or another version. */
  async tailor(appId: number, req: { baseVersionId?: number; emphasis?: string } | null): Promise<VersionDto> {
    const app = await this.findApp(appId);
    let analysis: JobAnalysis | null = app.analysis_json ? JSON.parse(app.analysis_json) : null;
    const snapshot = app.master_snapshot_json ? normalizeMaster(JSON.parse(app.master_snapshot_json)) : null;
    if (!analysis) {
      const against = snapshot ?? await this.requireMaster();
      analysis = normalizeAnalysis(await this.aiStep(() => this.d.ai.analyze(against, app.job_post_text)));
      await this.d.db.updateApp(this.d.userId, appId, { analysis_json: JSON.stringify(analysis) });
    }

    let base: MasterCv;
    let baseLabel: string;
    if (req?.baseVersionId != null) {
      const v = await this.findVersion(Number(req.baseVersionId));
      const owner = await this.findApp(v.application_id);
      base = toFinalCv(parseContent(v.content_json));
      baseLabel = `${owner.company} v${v.version_number}`;
    } else {
      base = snapshot ?? await this.requireMaster();
      baseLabel = "Master CV";
    }
    if (isBlankMaster(base)) throw badRequest("The CV to start from is empty.");

    const emphasis = req?.emphasis?.trim() || "Balanced";
    const content = assemble(base, await this.aiStep(() => this.d.ai.tailor(base, analysis, app.job_post_text, emphasis)));
    const id = await this.d.db.insertVersion(appId, `Generated from ${baseLabel} · emphasis: ${emphasis.toLowerCase()}`,
      baseLabel, JSON.stringify(content));
    return this.getVersion(id);
  }

  /** Autosave of a draft. Sent versions are locked. */
  async saveDraft(id: number, req: { content?: VersionContent } | null): Promise<VersionDto> {
    const v = await this.findVersion(id);
    if (v.sent_at) throw conflict(`v${v.version_number} was sent and is locked. Start a new draft to make changes.`);
    if (!req?.content) throw badRequest("content is required");
    await this.d.db.updateVersionContent(v, JSON.stringify(withIds(req.content)));
    return this.getVersion(id);
  }

  /** Freezes the version as the copy the employer received. */
  async send(id: number): Promise<VersionDto> {
    const v = await this.findVersion(id);
    if (!v.sent_at) await this.d.db.markSent(v);
    return this.getVersion(id);
  }

  /** New draft with the same content as an existing version. */
  async copy(id: number): Promise<VersionDto> {
    const v = await this.findVersion(id);
    const newId = await this.d.db.insertVersion(v.application_id, `Draft from v${v.version_number}`,
      `v${v.version_number}`, JSON.stringify(parseContent(v.content_json)));
    return this.getVersion(newId);
  }

  async deleteVersion(id: number) {
    const v = await this.findVersion(id);
    if (v.sent_at) throw conflict("Sent versions are kept as a record and can't be deleted.");
    await this.d.db.deleteVersion(v);
  }

  /** Runs one AI request if the user is still under today's limit. */
  private async aiStep<T>(fn: () => Promise<T>): Promise<T> {
    const used = await this.d.db.bumpAiUsage(this.d.userId);
    if (used > this.d.aiDailyLimit) {
      throw tooMany(`You've reached today's limit of ${this.d.aiDailyLimit} AI requests. It resets at midnight UTC.`);
    }
    return fn();
  }

  /* ---------------- mapping ---------------- */

  private async findApp(id: number) {
    const app = Number.isInteger(id) ? await this.d.db.getApp(this.d.userId, id) : null;
    if (!app) throw notFound("Application not found");
    return app;
  }

  private async findVersion(id: number) {
    const v = Number.isInteger(id) ? await this.d.db.getVersion(this.d.userId, id) : null;
    if (!v) throw notFound("Version not found");
    return v;
  }

  private toVersionSummary(v: VersionRow): VersionSummary {
    const c = parseContent(v.content_json);
    return {
      id: v.id, versionNumber: v.version_number, note: v.note, baseLabel: v.base_label ?? EARLIER,
      createdAt: v.created_at, updatedAt: v.updated_at, sentAt: v.sent_at, score: score(c), pending: pendingCount(c),
    };
  }

  private toSummary(a: AppRow, versions: VersionRow[]): ApplicationSummary {
    const analysis: JobAnalysis | null = a.analysis_json ? JSON.parse(a.analysis_json) : null;
    return {
      id: a.id, company: a.company, role: a.role, location: a.location, status: a.status as Status,
      createdAt: a.created_at, updatedAt: a.updated_at, analyzed: !!analysis,
      masterMatch: analysis ? analysis.masterMatch : null, versionCount: versions.length,
      latest: versions.length ? this.toVersionSummary(versions[0]) : null, jobUrl: a.job_url,
    };
  }

  private toDetail(a: AppRow, versions: VersionRow[]): ApplicationDetail {
    return {
      id: a.id, company: a.company, role: a.role, location: a.location, workMode: a.work_mode, seniority: a.seniority,
      jobUrl: a.job_url, jobPostText: a.job_post_text, status: a.status as Status,
      createdAt: a.created_at, updatedAt: a.updated_at,
      analysis: a.analysis_json ? JSON.parse(a.analysis_json) : null,
      masterSnapshot: a.master_snapshot_json ? normalizeMaster(JSON.parse(a.master_snapshot_json)) : null,
      versions: versions.map((v) => this.toVersionSummary(v)),
    };
  }

  private toDto(v: VersionRow): VersionDto {
    const content = parseContent(v.content_json);
    return {
      id: v.id, applicationId: v.application_id, versionNumber: v.version_number, note: v.note,
      baseLabel: v.base_label ?? EARLIER, createdAt: v.created_at, updatedAt: v.updated_at, sentAt: v.sent_at,
      score: score(content), content,
    };
  }
}
