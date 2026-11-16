import type {
  ApplicationDetail, MasterCv, MasterDto, Overview, Status, VersionContent, VersionDto,
} from "../types";

/** API origin. Empty (same origin) both in production, where the Worker serves the app, and in local dev, where Vite proxies /api. */
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
    } catch { /* not JSON */ }
    throw new Error(message);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  overview: () => request<Overview>("/overview"),

  getMaster: () => request<MasterDto>("/master"),
  saveMaster: (cv: MasterCv) => request<MasterDto>("/master", { method: "PUT", body: json(cv) }),
  importMaster: (text: string) => request<MasterCv>("/master/import", { method: "POST", body: json({ text }) }),

  analyze: (body: { jobUrl?: string; jobPostText?: string }) =>
    request<ApplicationDetail>("/applications", { method: "POST", body: json(body) }),
  reanalyze: (id: number) => request<ApplicationDetail>(`/applications/${id}/analysis`, { method: "POST" }),
  getApplication: (id: number) => request<ApplicationDetail>(`/applications/${id}`),
  updateApplication: (id: number, body: Partial<{ company: string; role: string; location: string; status: Status }>) =>
    request<ApplicationDetail>(`/applications/${id}`, { method: "PATCH", body: json(body) }),
  deleteApplication: (id: number) => request<void>(`/applications/${id}`, { method: "DELETE" }),

  tailor: (appId: number, body: { baseVersionId?: number; emphasis: string }) =>
    request<VersionDto>(`/applications/${appId}/versions`, { method: "POST", body: json(body) }),
  getVersion: (id: number) => request<VersionDto>(`/versions/${id}`),
  saveVersion: (id: number, content: VersionContent) =>
    request<VersionDto>(`/versions/${id}`, { method: "PUT", body: json({ content }) }),
  sendVersion: (id: number) => request<VersionDto>(`/versions/${id}/send`, { method: "POST" }),
  copyVersion: (id: number) => request<VersionDto>(`/versions/${id}/copy`, { method: "POST" }),
  deleteVersion: (id: number) => request<void>(`/versions/${id}`, { method: "DELETE" }),
};
