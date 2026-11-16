/** All SQL lives here. Rows use snake_case; the service maps them to API shapes. */

export interface MasterRow { id: number; cv_json: string | null; legacy_text: string | null; updated_at: string }

export interface AppRow {
  id: number; company: string; role: string; location: string; work_mode: string; seniority: string;
  job_url: string | null; job_post_text: string; status: string; analysis_json: string | null;
  master_snapshot_json: string | null; created_at: string; updated_at: string;
}

export interface VersionRow {
  id: number; application_id: number; version_number: number; note: string; base_label: string | null;
  content_json: string; created_at: string; updated_at: string; sent_at: string | null;
}

export const now = () => new Date().toISOString();

export class Db {
  constructor(private db: D1Database) {}

  getMaster() {
    return this.db.prepare("SELECT * FROM master_profile WHERE id = 1").first<MasterRow>();
  }

  async saveMaster(cvJson: string) {
    await this.db.prepare(
      `INSERT INTO master_profile (id, cv_json, updated_at) VALUES (1, ?1, ?2)
       ON CONFLICT(id) DO UPDATE SET cv_json = excluded.cv_json, updated_at = excluded.updated_at`,
    ).bind(cvJson, now()).run();
  }

  async listApps() {
    return (await this.db.prepare("SELECT * FROM job_application ORDER BY updated_at DESC, id DESC").all<AppRow>()).results;
  }

  getApp(id: number) {
    return this.db.prepare("SELECT * FROM job_application WHERE id = ?1").bind(id).first<AppRow>();
  }

  async insertApp(a: Omit<AppRow, "id" | "created_at" | "updated_at">): Promise<number> {
    const t = now();
    const row = await this.db.prepare(
      `INSERT INTO job_application (company, role, location, work_mode, seniority, job_url, job_post_text,
         status, analysis_json, master_snapshot_json, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11) RETURNING id`,
    ).bind(a.company, a.role, a.location, a.work_mode, a.seniority, a.job_url, a.job_post_text,
      a.status, a.analysis_json, a.master_snapshot_json, t).first<{ id: number }>();
    return row!.id;
  }

  /** Updates the given columns and the updated_at timestamp. */
  async updateApp(id: number, fields: Partial<Omit<AppRow, "id" | "created_at" | "updated_at">>) {
    const cols = Object.keys(fields) as (keyof typeof fields)[];
    const sets = cols.map((c, i) => `${c} = ?${i + 2}`);
    sets.push(`updated_at = ?${cols.length + 2}`);
    await this.db.prepare(`UPDATE job_application SET ${sets.join(", ")} WHERE id = ?1`)
      .bind(id, ...cols.map((c) => fields[c] ?? null), now()).run();
  }

  touchApp(id: number) {
    return this.db.prepare("UPDATE job_application SET updated_at = ?2 WHERE id = ?1").bind(id, now()).run();
  }

  async deleteApp(id: number) {
    await this.db.batch([
      this.db.prepare("DELETE FROM cv_version WHERE application_id = ?1").bind(id),
      this.db.prepare("DELETE FROM job_application WHERE id = ?1").bind(id),
    ]);
  }

  async versionsFor(appId: number) {
    return (await this.db.prepare("SELECT * FROM cv_version WHERE application_id = ?1 ORDER BY version_number DESC")
      .bind(appId).all<VersionRow>()).results;
  }

  async allVersions() {
    return (await this.db.prepare("SELECT * FROM cv_version ORDER BY application_id, version_number DESC").all<VersionRow>()).results;
  }

  getVersion(id: number) {
    return this.db.prepare("SELECT * FROM cv_version WHERE id = ?1").bind(id).first<VersionRow>();
  }

  /** Adds the next version number for the application and touches the application. */
  async insertVersion(appId: number, note: string, baseLabel: string, contentJson: string): Promise<number> {
    const t = now();
    const [row] = await this.db.batch<{ id: number }>([
      this.db.prepare(
        `INSERT INTO cv_version (application_id, version_number, note, base_label, content_json, created_at, updated_at)
         VALUES (?1, (SELECT COALESCE(MAX(version_number), 0) + 1 FROM cv_version WHERE application_id = ?1), ?2, ?3, ?4, ?5, ?5)
         RETURNING id`,
      ).bind(appId, note, baseLabel, contentJson, t),
      this.db.prepare("UPDATE job_application SET updated_at = ?2 WHERE id = ?1").bind(appId, t),
    ]);
    return row.results[0].id;
  }

  async updateVersionContent(v: VersionRow, contentJson: string) {
    const t = now();
    await this.db.batch([
      this.db.prepare("UPDATE cv_version SET content_json = ?2, updated_at = ?3 WHERE id = ?1 AND sent_at IS NULL").bind(v.id, contentJson, t),
      this.db.prepare("UPDATE job_application SET updated_at = ?2 WHERE id = ?1").bind(v.application_id, t),
    ]);
  }

  async markSent(v: VersionRow) {
    const t = now();
    await this.db.batch([
      this.db.prepare("UPDATE cv_version SET sent_at = ?2 WHERE id = ?1 AND sent_at IS NULL").bind(v.id, t),
      this.db.prepare(
        "UPDATE job_application SET updated_at = ?2, status = CASE WHEN status = 'DRAFT' THEN 'APPLIED' ELSE status END WHERE id = ?1",
      ).bind(v.application_id, t),
    ]);
  }

  async deleteVersion(v: VersionRow) {
    await this.db.batch([
      this.db.prepare("DELETE FROM cv_version WHERE id = ?1 AND sent_at IS NULL").bind(v.id),
      this.db.prepare("UPDATE job_application SET updated_at = ?2 WHERE id = ?1").bind(v.application_id, now()),
    ]);
  }
}
