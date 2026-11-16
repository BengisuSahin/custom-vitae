import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { CvAi } from "../src/ai";
import type { Bindings } from "../src/env";
import { createApp } from "../src/index";
import { fetchJobPostText, htmlToText } from "../src/jobPostFetcher";
import type { JobAnalysis, MasterCv } from "../../frontend/src/types";
import type { TailorOutput } from "../src/schemas";

const MASTER: MasterCv = {
  header: { fullName: "Ada Lovelace", headline: "Engineering Manager", email: "ada@example.com", phone: "", location: "Amsterdam", links: [] },
  summary: "Backend engineer turned manager.",
  experience: [
    { title: "Engineering Manager", company: "Bitvavo", location: "Amsterdam", startDate: "2026", endDate: "Present",
      bullets: ["Lead the transfers team.", "Built node integrations.", "Own wallet sweeps."] },
    { title: "Engineer", company: "OldCo", location: "Utrecht", startDate: "2018", endDate: "2025", bullets: ["Wrote Java services."] },
  ],
  skills: [{ category: "Tech", items: ["Java", "Kotlin", "SQL"] }],
  education: [], projects: [], certifications: [], languages: [],
};

const ANALYSIS: JobAnalysis = {
  company: "Lumen Bank", role: "Head of Backend", location: "Amsterdam", workMode: "Hybrid", seniority: "Director",
  requirements: [
    { id: "x", text: "Kafka", importance: "MUST", coverage: "PARTIAL", evidence: "Implied." },
    { id: "y", text: "Hiring managers", importance: "MUST", coverage: "GAP", evidence: "Missing." },
  ],
  keywords: [{ label: "Java", inCvWording: true }], masterMatch: 71, projectedMin: 84, projectedMax: 88,
};

const TAILOR: TailorOutput = {
  summary: { original: "Backend engineer turned manager.", suggested: "Engineering manager leading regulated payment teams.",
    kind: "REPHRASE", reason: "Leads with leadership.", scoreGain: 4, requirementIds: ["r1"] },
  roles: [{ sourceIndex: 0, bullets: [
    { original: "Lead the transfers team.", suggested: "Lead the Crypto Transfers team.", kind: "REPHRASE", reason: "Specific.", scoreGain: 3, requirementIds: [] },
    { original: "Own wallet sweeps.", suggested: "Own wallet sweeps.", kind: "UNCHANGED", reason: "", scoreGain: 0, requirementIds: [] },
    { original: "Ran Kafka at scale.", suggested: "Ran Kafka at scale.", kind: "UNCHANGED", reason: "", scoreGain: 5, requirementIds: ["r1"] },
  ] }],
  skills: [{ category: "Tech", items: ["Kotlin", "Java", "Rust"] }],
  baseScore: 70,
};

const fakeAi: CvAi = {
  importMaster: async () => MASTER,
  analyze: async () => structuredClone(ANALYSIS),
  tailor: async () => structuredClone(TAILOR),
};

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Bindings>>>;
const app = createApp(() => fakeAi);

/** A browser stand-in: keeps its session cookie between calls. */
class Client {
  cookie = "";
  constructor(private envOverrides: Partial<Bindings> = {}) {}

  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.fetch(new Request(`http://localhost${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), { ...proxy.env, ...this.envOverrides });
    const set = res.headers.get("Set-Cookie");
    if (set) this.cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null, setCookie: set };
  }
}

beforeAll(async () => {
  proxy = await getPlatformProxy<Bindings>({ configPath: "test/wrangler.test.jsonc", persist: false });
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) {
    const sql = readFileSync(new URL(file, dir), "utf8").replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
    await proxy.env.DB.batch(sql.map((s) => proxy.env.DB.prepare(s)));
  }
});
afterAll(async () => { await proxy?.dispose(); });

const ada = new Client();
const bob = new Client();
const sql = (q: string, ...args: unknown[]) => proxy.env.DB.prepare(q).bind(...args);

describe("accounts", () => {
  it("requires sign-in for the API", async () => {
    const r = await new Client().call("GET", "/api/overview");
    expect(r.status).toBe(401);
    expect(r.json.message).toBe("Please sign in.");
  });

  it("gives data saved before accounts existed to the first account", async () => {
    const t = new Date().toISOString();
    await sql("INSERT INTO master_profile (id, legacy_text, updated_at) VALUES (1, 'My old CV text', ?1)", t).run();
    await sql("INSERT INTO job_application (company, role, job_post_text, created_at, updated_at) VALUES ('OldCo', 'Dev', 'Old post', ?1, ?1)", t).run();

    expect((await new Client().call("GET", "/api/auth/config")).json.signupAvailable).toBe(true);
    const r = await ada.call("POST", "/api/auth/signup", { email: "Ada@Example.com ", password: "correct horse", name: "Ada" });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ email: "ada@example.com", name: "Ada" });
    expect(r.setCookie).toMatch(/cv_session=.+; .*HttpOnly/i);
    expect(r.setCookie).toMatch(/SameSite=Lax/i);

    expect((await ada.call("GET", "/api/master")).json.legacyText).toBe("My old CV text");
    expect((await ada.call("GET", "/api/overview")).json.applications.map((a: { company: string }) => a.company)).toEqual(["OldCo"]);
  });

  it("stores only a hash of the password and of the session token", async () => {
    const user = await sql("SELECT password_hash FROM users WHERE email = 'ada@example.com'").first<{ password_hash: string }>();
    expect(user!.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(user!.password_hash).not.toContain("correct horse");
    const token = ada.cookie.split("=")[1];
    expect(await sql("SELECT 1 FROM sessions WHERE token_hash = ?1", token).first()).toBeNull();
  });

  it("only lets invited emails sign up after the first account", async () => {
    const r = await new Client().call("POST", "/api/auth/signup", { email: "eve@example.com", password: "password123" });
    expect(r.status).toBe(403);
    expect((await bob.call("POST", "/api/auth/signup", { email: "bob@example.com", password: "bobs password" })).status).toBe(201);
    const dup = await new Client().call("POST", "/api/auth/signup", { email: "BOB@example.com", password: "another one" });
    expect(dup.status).toBe(409);
  });

  it("validates sign-up input", async () => {
    const c = new Client({ SIGNUP_MODE: "open" });
    expect((await c.call("POST", "/api/auth/signup", { email: "not-an-email", password: "password123" })).status).toBe(400);
    expect((await c.call("POST", "/api/auth/signup", { email: "x@example.com", password: "short" })).status).toBe(400);
  });

  it("signs in, signs out, and rejects wrong passwords with one generic message", async () => {
    const c = new Client();
    const wrong = await c.call("POST", "/api/auth/login", { email: "ada@example.com", password: "nope nope" });
    const unknown = await c.call("POST", "/api/auth/login", { email: "nobody@example.com", password: "nope nope" });
    expect(wrong.status).toBe(401);
    expect(wrong.json.message).toBe(unknown.json.message);

    expect((await c.call("POST", "/api/auth/login", { email: "ADA@example.com", password: "correct horse" })).status).toBe(200);
    expect((await c.call("GET", "/api/auth/me")).json.email).toBe("ada@example.com");
    expect((await c.call("POST", "/api/auth/logout")).status).toBe(204);
    expect((await c.call("GET", "/api/auth/me")).status).toBe(401);
  });

  it("locks an email after too many wrong passwords", async () => {
    const c = new Client({ SIGNUP_MODE: "open" });
    await c.call("POST", "/api/auth/signup", { email: "carol@example.com", password: "carols password" });
    for (let i = 0; i < 10; i++) await c.call("POST", "/api/auth/login", { email: "carol@example.com", password: "wrong guess" });
    const r = await c.call("POST", "/api/auth/login", { email: "carol@example.com", password: "carols password" });
    expect(r.status).toBe(429);
  });

  it("blocks changes sent from other websites", async () => {
    const r = await ada.call("PUT", "/api/master", MASTER, { Origin: "https://evil.example" });
    expect(r.status).toBe(403);
    const form = await ada.call("PUT", "/api/master", MASTER, { "Content-Type": "application/x-www-form-urlencoded" });
    expect(form.status).toBe(403);
  });
});

describe("CV workflow", () => {
  let adaApp = 0;
  let adaV1 = 0;

  it("runs the full flow: master → analyse → tailor → review → send → new draft", async () => {
    let r = await ada.call("PUT", "/api/master", MASTER);
    expect(r.json.stats).toEqual({ roles: 2, bullets: 4, skills: 3 });

    r = await ada.call("POST", "/api/applications", { jobPostText: "We need Java" });
    expect(r.status).toBe(201);
    expect(r.json.company).toBe("Lumen Bank");
    expect(r.json.analysis.requirements[0].id).toBe("r1");
    adaApp = r.json.id;

    r = await ada.call("POST", `/api/applications/${adaApp}/versions`, { emphasis: "Leadership and scale" });
    expect(r.status).toBe(201);
    const v1 = r.json;
    adaV1 = v1.id;
    expect(v1).toMatchObject({ versionNumber: 1, baseLabel: "Master CV", score: 70 });
    expect(v1.content.summary).toMatchObject({ kind: "REPHRASE", decision: "PENDING" });
    expect(v1.content.experience).toHaveLength(2);
    expect(v1.content.experience[0].bullets[2]).toMatchObject({ kind: "CONFIRM", original: "" });
    expect(v1.content.skills[0].items).toEqual(["Kotlin", "Java"]);

    v1.content.summary.decision = "ACCEPTED";
    expect((await ada.call("PUT", `/api/versions/${v1.id}`, { content: v1.content })).json.score).toBe(74);

    expect((await ada.call("POST", `/api/versions/${v1.id}/send`)).json.sentAt).toBeTruthy();
    expect((await ada.call("PUT", `/api/versions/${v1.id}`, { content: v1.content })).status).toBe(409);
    expect((await ada.call("DELETE", `/api/versions/${v1.id}`)).status).toBe(409);
    expect((await ada.call("GET", `/api/applications/${adaApp}`)).json.status).toBe("APPLIED");

    r = await ada.call("POST", `/api/versions/${v1.id}/copy`);
    expect(r.json).toMatchObject({ versionNumber: 2, sentAt: null });
    expect(r.json.content.summary.decision).toBe("ACCEPTED");
  });

  it("keeps each user's data private", async () => {
    // Bob starts with nothing of Ada's
    expect((await bob.call("GET", "/api/overview")).json.applications).toEqual([]);
    expect((await bob.call("GET", "/api/master")).json.cv.header.fullName).toBe("");
    // and can't read, change, copy, base on, or delete Ada's things
    expect((await bob.call("GET", `/api/applications/${adaApp}`)).status).toBe(404);
    expect((await bob.call("GET", `/api/versions/${adaV1}`)).status).toBe(404);
    expect((await bob.call("PATCH", `/api/applications/${adaApp}`, { status: "REJECTED" })).status).toBe(404);
    expect((await bob.call("POST", `/api/versions/${adaV1}/copy`)).status).toBe(404);
    expect((await bob.call("DELETE", `/api/applications/${adaApp}`)).status).toBe(404);

    await bob.call("PUT", "/api/master", { ...MASTER, header: { ...MASTER.header, fullName: "Bob" } });
    const bobApp = (await bob.call("POST", "/api/applications", { jobPostText: "Bob's job" })).json.id;
    expect((await bob.call("POST", `/api/applications/${bobApp}/versions`, { baseVersionId: adaV1 })).status).toBe(404);

    // Ada's data is untouched
    expect((await ada.call("GET", `/api/applications/${adaApp}`)).json.status).toBe("APPLIED");
    expect((await ada.call("GET", "/api/master")).json.cv.header.fullName).toBe("Ada Lovelace");
  });

  it("limits AI requests per user per day", async () => {
    const limited = new Client({ AI_DAILY_LIMIT: "1", SIGNUP_MODE: "open" });
    await limited.call("POST", "/api/auth/signup", { email: "dan@example.com", password: "dans password" });
    expect((await limited.call("POST", "/api/master/import", { text: "my cv" })).status).toBe(200);
    const r = await limited.call("POST", "/api/master/import", { text: "my cv" });
    expect(r.status).toBe(429);
    expect(r.json.message).toContain("limit of 1");
  });

  it("opens versions saved by the earlier Java app", async () => {
    const legacy = JSON.stringify({
      header: { fullName: "Old Me", headline: "", email: "", phone: "", location: "", links: [] },
      summary: "Old summary", skills: [{ category: "Tech", items: ["Java"] }],
      experience: [{ title: "Dev", company: "Acme", location: "", startDate: "2020", endDate: "2022", bullets: ["Did things"] }],
      education: [], projects: [], certifications: [], languages: [], insights: { matchScore: 77 },
    });
    const t = new Date().toISOString();
    const v = await sql(
      "INSERT INTO cv_version (application_id, version_number, note, content_json, created_at, updated_at) VALUES (?1, 99, 'AI generated', ?2, ?3, ?3) RETURNING id",
      adaApp, legacy, t,
    ).first<{ id: number }>();
    const r = await ada.call("GET", `/api/versions/${v!.id}`);
    expect(r.json).toMatchObject({ score: 77, baseLabel: "your earlier CV" });
    expect(r.json.content.summary).toMatchObject({ original: "Old summary", kind: "UNCHANGED" });
  });

  it("deletes an account and all of its data, after confirming the password", async () => {
    expect((await bob.call("DELETE", "/api/auth/account", { password: "wrong" })).status).toBe(401);
    expect((await bob.call("DELETE", "/api/auth/account", { password: "bobs password" })).status).toBe(204);
    expect((await bob.call("GET", "/api/overview")).status).toBe(401);
    const left = await sql(
      "SELECT (SELECT COUNT(*) FROM users WHERE email='bob@example.com') u, (SELECT COUNT(*) FROM job_application a JOIN users x ON x.id=a.user_id WHERE x.email='bob@example.com') a",
    ).first<{ u: number; a: number }>();
    expect(left).toEqual({ u: 0, a: 0 });
    expect((await ada.call("GET", "/api/overview")).status).toBe(200);
  });

  it("returns readable errors", async () => {
    expect((await ada.call("GET", "/api/versions/99999")).json.message).toBe("Version not found");
    expect((await ada.call("GET", "/api/nope")).status).toBe(404);
    expect((await ada.call("PATCH", `/api/applications/${adaApp}`, { status: "HIRED" })).status).toBe(400);
  });
});

describe("job post fetching", () => {
  it("turns HTML into readable text", () => {
    const text = htmlToText("<html><head><style>x{}</style></head><body><nav>Menu</nav><h1>Engineer</h1><ul><li>Java</li><li>Kafka &amp; SQL</li></ul><script>evil()</script></body></html>");
    expect(text).toContain("Engineer");
    expect(text).toContain("• Kafka & SQL");
    expect(text).not.toContain("evil");
    expect(text).not.toContain("Menu");
  });

  it("refuses local and private addresses", async () => {
    await expect(fetchJobPostText("http://localhost:8080/admin")).rejects.toThrow(/private network/);
    await expect(fetchJobPostText("http://192.168.1.1/")).rejects.toThrow(/private network/);
    await expect(fetchJobPostText("ftp://example.com")).rejects.toThrow(/web link/);
  });
});
