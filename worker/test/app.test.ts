import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { CvAi } from "../src/ai";
import type { Bindings } from "../src/env";
import { createApp } from "../src/index";
import { htmlToText, fetchJobPostText } from "../src/jobPostFetcher";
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

async function call(method: string, path: string, body?: unknown) {
  const res = await app.fetch(new Request(`http://test${path}`, {
    method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  }), proxy.env);
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

beforeAll(async () => {
  proxy = await getPlatformProxy<Bindings>({ configPath: "test/wrangler.test.jsonc", persist: false });
  const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8")
    .replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
  await proxy.env.DB.batch(sql.map((s) => proxy.env.DB.prepare(s)));
});
afterAll(async () => { await proxy?.dispose(); });

describe("Custom Vitae API", () => {
  it("runs the full flow: master → analyse → tailor → review → send → new draft", async () => {
    let r = await call("POST", "/api/applications", { jobPostText: "We need Java" });
    expect(r.status).toBe(400);
    expect(r.json.message).toContain("master CV");

    r = await call("PUT", "/api/master", MASTER);
    expect(r.json.stats).toEqual({ roles: 2, bullets: 4, skills: 3 });

    r = await call("POST", "/api/applications", { jobPostText: "We need Java" });
    expect(r.status).toBe(201);
    expect(r.json.company).toBe("Lumen Bank");
    expect(r.json.analysis.requirements[0].id).toBe("r1");
    expect(r.json.masterSnapshot.header.fullName).toBe("Ada Lovelace");
    const appId = r.json.id;

    r = await call("POST", `/api/applications/${appId}/versions`, { emphasis: "Leadership and scale" });
    expect(r.status).toBe(201);
    const v1 = r.json;
    expect(v1.versionNumber).toBe(1);
    expect(v1.baseLabel).toBe("Master CV");
    expect(v1.score).toBe(70);
    expect(v1.content.summary).toMatchObject({ kind: "REPHRASE", decision: "PENDING" });
    expect(v1.content.experience).toHaveLength(2);                       // every base role kept
    expect(v1.content.experience[1].company).toBe("OldCo");             // in base order
    expect(v1.content.experience[0].bullets[2]).toMatchObject({ kind: "CONFIRM", original: "" }); // invented text needs confirmation
    expect(v1.content.skills[0].items).toEqual(["Kotlin", "Java"]);     // skill not in master CV dropped
    expect(v1.content.skillsReordered).toBe(true);

    v1.content.summary.decision = "ACCEPTED";
    r = await call("PUT", `/api/versions/${v1.id}`, { content: v1.content });
    expect(r.json.score).toBe(74);

    r = await call("POST", `/api/versions/${v1.id}/send`);
    expect(r.json.sentAt).toBeTruthy();
    expect((await call("PUT", `/api/versions/${v1.id}`, { content: v1.content })).status).toBe(409);
    expect((await call("DELETE", `/api/versions/${v1.id}`)).status).toBe(409);
    expect((await call("GET", `/api/applications/${appId}`)).json.status).toBe("APPLIED");

    r = await call("POST", `/api/versions/${v1.id}/copy`);
    expect(r.status).toBe(201);
    expect(r.json.versionNumber).toBe(2);
    expect(r.json.sentAt).toBeNull();
    expect(r.json.content.summary.decision).toBe("ACCEPTED");

    const app2 = (await call("POST", "/api/applications", { jobPostText: "Another job" })).json.id;
    r = await call("POST", `/api/applications/${app2}/versions`, { baseVersionId: v1.id });
    expect(r.json.baseLabel).toBe("Lumen Bank v1");

    const o = (await call("GET", "/api/overview")).json;
    expect(o.applications.find((a: { id: number }) => a.id === appId).latest.versionNumber).toBe(2);
    expect(o.applications.find((a: { id: number }) => a.id === app2).versionCount).toBe(1);

    expect((await call("DELETE", `/api/applications/${app2}`)).status).toBe(204);
    expect((await call("GET", `/api/applications/${app2}`)).status).toBe(404);
  });

  it("opens versions saved by the earlier Java app", async () => {
    const legacy = JSON.stringify({
      header: { fullName: "Old Me", headline: "", email: "", phone: "", location: "", links: [] },
      summary: "Old summary", skills: [{ category: "Tech", items: ["Java"] }],
      experience: [{ title: "Dev", company: "Acme", location: "", startDate: "2020", endDate: "2022", bullets: ["Did things"] }],
      education: [], projects: [], certifications: [], languages: [], insights: { matchScore: 77 },
    });
    const t = new Date().toISOString();
    const app = await proxy.env.DB.prepare(
      "INSERT INTO job_application (company, role, job_post_text, created_at, updated_at) VALUES ('Acme','Dev','Old post',?1,?1) RETURNING id",
    ).bind(t).first<{ id: number }>();
    const v = await proxy.env.DB.prepare(
      "INSERT INTO cv_version (application_id, version_number, note, content_json, created_at, updated_at) VALUES (?1,1,'AI generated',?2,?3,?3) RETURNING id",
    ).bind(app!.id, legacy, t).first<{ id: number }>();

    const r = await call("GET", `/api/versions/${v!.id}`);
    expect(r.status).toBe(200);
    expect(r.json.score).toBe(77);
    expect(r.json.baseLabel).toBe("your earlier CV");
    expect(r.json.content.summary).toMatchObject({ original: "Old summary", kind: "UNCHANGED" });
    expect(r.json.content.experience[0].bullets[0].suggested).toBe("Did things");
  });

  it("returns readable errors", async () => {
    expect((await call("GET", "/api/versions/99999")).json.message).toBe("Version not found");
    expect((await call("GET", "/api/nope")).status).toBe(404);
    expect((await call("PATCH", "/api/applications/1", { status: "HIRED" })).status).toBe(400);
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
