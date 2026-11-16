/**
 * All SQL lives here. Rows use snake_case; the service maps them to API shapes.
 * Every application/version query is scoped to a user id, so one account can never reach another's data.
 */

export interface MasterRow { user_id: number; cv_json: string | null; legacy_text: string | null; updated_at: string }

export interface AppRow {
  id: number; user_id: number | null; company: string; role: string; location: string; work_mode: string;
  seniority: string; job_url: string | null; job_post_text: string; status: string; analysis_json: string | null;
  master_snapshot_json: string | null; created_at: string; updated_at: string;
}

export interface VersionRow {
  id: number; application_id: number; version_number: number; note: string; base_label: string | null;
  content_json: string; created_at: string; updated_at: string; sent_at: string | null;
}

export interface UserRow { id: number; email: string; name: string; password_hash: string; created_at: string }

export const now = () => new Date().toISOString();

type AppFields = Omit<AppRow, "id" | "user_id" | "created_at" | "updated_at">;

export class Db {
  constructor(private db: D1Database) {}

  /* ---------------- users and sessions ---------------- */

  getUserByEmail(email: string) {
    return this.db.prepare("SELECT * FROM users WHERE email = ?1").bind(email).first<UserRow>();
  }

  getUser(id: number) {
    return this.db.prepare("SELECT * FROM users WHERE id = ?1").bind(id).first<UserRow>();
  }

  async countUsers() {
    return (await this.db.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>())!.n;
  }

  async insertUser(email: string, name: string, passwordHash: string): Promise<number> {
    const row = await this.db.prepare(
      "INSERT INTO users (email, name, password_hash, created_at) VALUES (?1, ?2, ?3, ?4) RETURNING id",
    ).bind(email, name, passwordHash, now()).first<{ id: number }>();
    return row!.id;
  }

  /** Gives data from before accounts existed (no owner) to this user. */
  async claimUnownedData(userId: number) {
    await this.db.batch([
      this.db.prepare("UPDATE job_application SET user_id = ?1 WHERE user_id IS NULL").bind(userId),
      this.db.prepare(
        `INSERT OR IGNORE INTO master_cv (user_id, cv_json, legacy_text, updated_at)
         SELECT ?1, cv_json, legacy_text, updated_at FROM master_profile WHERE id = 1`,
      ).bind(userId),
      this.db.prepare("DELETE FROM master_profile"),
    ]);
  }

  async deleteUser(userId: number) {
    // Versions, applications, master CV, sessions and usage go with it (ON DELETE CASCADE).
    await this.db.batch([
      this.db.prepare("DELETE FROM cv_version WHERE application_id IN (SELECT id FROM job_application WHERE user_id = ?1)").bind(userId),
      this.db.prepare("DELETE FROM job_application WHERE user_id = ?1").bind(userId),
      this.db.prepare("DELETE FROM users WHERE id = ?1").bind(userId),
    ]);
  }

  insertSession(tokenHash: string, userId: number, expiresAt: string) {
    return this.db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(tokenHash, userId, now(), expiresAt).run();
  }

  sessionUser(tokenHash: string) {
    return this.db.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
    ).bind(tokenHash, now()).first<UserRow>();
  }

  deleteSession(tokenHash: string) {
    return this.db.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(tokenHash).run();
  }

  deleteExpiredSessions(userId: number) {
    return this.db.prepare("DELETE FROM sessions WHERE user_id = ?1 AND expires_at <= ?2").bind(userId, now()).run();
  }

  /* ---------------- rate limits ---------------- */

  async failedLogins(email: string, windowStart: string) {
    const row = await this.db.prepare("SELECT count FROM login_attempts WHERE email = ?1 AND window_start > ?2")
      .bind(email, windowStart).first<{ count: number }>();
    return row?.count ?? 0;
  }

  recordFailedLogin(email: string, windowStart: string) {
    return this.db.prepare(
      `INSERT INTO login_attempts (email, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT(email) DO UPDATE SET
         count = CASE WHEN window_start > ?3 THEN count + 1 ELSE 1 END,
         window_start = CASE WHEN window_start > ?3 THEN window_start ELSE ?2 END`,
    ).bind(email, now(), windowStart).run();
  }

  clearFailedLogins(email: string) {
    return this.db.prepare("DELETE FROM login_attempts WHERE email = ?1").bind(email).run();
  }

  /** Counts one AI request for today and returns the new total. */
  async bumpAiUsage(userId: number): Promise<number> {
    const day = now().slice(0, 10);
    const row = await this.db.prepare(
      `INSERT INTO ai_usage (user_id, day, count) VALUES (?1, ?2, 1)
       ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 RETURNING count`,
    ).bind(userId, day).first<{ count: number }>();
    return row!.count;
  }

  /* ---------------- master CV ---------------- */

  getMaster(userId: number) {
    return this.db.prepare("SELECT * FROM master_cv WHERE user_id = ?1").bind(userId).first<MasterRow>();
  }

  async saveMaster(userId: number, cvJson: string) {
    await this.db.prepare(
      `INSERT INTO master_cv (user_id, cv_json, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(user_id) DO UPDATE SET cv_json = excluded.cv_json, updated_at = excluded.updated_at`,
    ).bind(userId, cvJson, now()).run();
  }

  /* ---------------- applications ---------------- */

  async listApps(userId: number) {
    return (await this.db.prepare("SELECT * FROM job_application WHERE user_id = ?1 ORDER BY updated_at DESC, id DESC")
      .bind(userId).all<AppRow>()).results;
  }

  getApp(userId: number, id: number) {
    return this.db.prepare("SELECT * FROM job_application WHERE id = ?1 AND user_id = ?2").bind(id, userId).first<AppRow>();
  }

  async insertApp(userId: number, a: AppFields): Promise<number> {
    const t = now();
    const row = await this.db.prepare(
      `INSERT INTO job_application (user_id, company, role, location, work_mode, seniority, job_url, job_post_text,
         status, analysis_json, master_snapshot_json, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12) RETURNING id`,
    ).bind(userId, a.company, a.role, a.location, a.work_mode, a.seniority, a.job_url, a.job_post_text,
      a.status, a.analysis_json, a.master_snapshot_json, t).first<{ id: number }>();
    return row!.id;
  }

  /** Updates the given columns and the updated_at timestamp. Only touches the user's own application. */
  async updateApp(userId: number, id: number, fields: Partial<AppFields>) {
    const cols = Object.keys(fields) as (keyof AppFields)[];
    const sets = cols.map((c, i) => `${c} = ?${i + 3}`);
    sets.push(`updated_at = ?${cols.length + 3}`);
    await this.db.prepare(`UPDATE job_application SET ${sets.join(", ")} WHERE id = ?1 AND user_id = ?2`)
      .bind(id, userId, ...cols.map((c) => fields[c] ?? null), now()).run();
  }

  async deleteApp(userId: number, id: number) {
    await this.db.batch([
      this.db.prepare("DELETE FROM cv_version WHERE application_id = (SELECT id FROM job_application WHERE id = ?1 AND user_id = ?2)").bind(id, userId),
      this.db.prepare("DELETE FROM job_application WHERE id = ?1 AND user_id = ?2").bind(id, userId),
    ]);
  }

  /* ---------------- versions (always through an application the user owns) ---------------- */

  async versionsFor(appId: number) {
    return (await this.db.prepare("SELECT * FROM cv_version WHERE application_id = ?1 ORDER BY version_number DESC")
      .bind(appId).all<VersionRow>()).results;
  }

  async allVersions(userId: number) {
    return (await this.db.prepare(
      `SELECT v.* FROM cv_version v JOIN job_application a ON a.id = v.application_id
       WHERE a.user_id = ?1 ORDER BY v.application_id, v.version_number DESC`,
    ).bind(userId).all<VersionRow>()).results;
  }

  getVersion(userId: number, id: number) {
    return this.db.prepare(
      `SELECT v.* FROM cv_version v JOIN job_application a ON a.id = v.application_id WHERE v.id = ?1 AND a.user_id = ?2`,
    ).bind(id, userId).first<VersionRow>();
  }

  /** Adds the next version number for an application (already checked to be the user's). */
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
