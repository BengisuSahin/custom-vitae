import { Hono } from "hono";
import { ClaudeCvAi, type CvAi } from "./ai";
import { Db } from "./db";
import type { Bindings } from "./env";
import { HttpError } from "./errors";
import { fetchJobPostText } from "./jobPostFetcher";
import { Service } from "./service";

/**
 * The API. Static files (the React app) are served by Workers Assets; only /api/* reaches this code.
 * `makeAi` lets tests swap in a fake AI.
 */
export function createApp(makeAi: (env: Bindings) => CvAi = (env) => new ClaudeCvAi(env.ANTHROPIC_API_KEY, env.AI_MODEL)) {
  const app = new Hono<{ Bindings: Bindings; Variables: { svc: Service } }>();

  app.use("/api/*", async (c, next) => {
    c.set("svc", new Service({ db: new Db(c.env.DB), ai: makeAi(c.env), fetchJobPost: fetchJobPostText }));
    await next();
  });

  const id = (raw: string) => Number(raw);
  const body = async <T>(req: Request): Promise<T | null> => {
    try { return (await req.json()) as T; } catch { return null; }
  };

  app.get("/api/overview", async (c) => c.json(await c.var.svc.overview()));

  app.get("/api/master", async (c) => c.json(await c.var.svc.getMaster()));
  app.put("/api/master", async (c) => c.json(await c.var.svc.saveMaster((await body(c.req.raw)) ?? {} as never)));
  app.post("/api/master/import", async (c) =>
    c.json(await c.var.svc.importMaster((await body<{ text?: string }>(c.req.raw))?.text ?? "")));

  app.post("/api/applications", async (c) =>
    c.json(await c.var.svc.analyze((await body(c.req.raw)) ?? {}), 201));
  app.get("/api/applications/:id", async (c) => c.json(await c.var.svc.getApplication(id(c.req.param("id")))));
  app.patch("/api/applications/:id", async (c) =>
    c.json(await c.var.svc.updateApplication(id(c.req.param("id")), (await body(c.req.raw)) ?? {})));
  app.delete("/api/applications/:id", async (c) => {
    await c.var.svc.deleteApplication(id(c.req.param("id")));
    return c.body(null, 204);
  });
  app.post("/api/applications/:id/analysis", async (c) => c.json(await c.var.svc.reanalyze(id(c.req.param("id")))));
  app.post("/api/applications/:id/versions", async (c) =>
    c.json(await c.var.svc.tailor(id(c.req.param("id")), await body(c.req.raw)), 201));

  app.get("/api/versions/:id", async (c) => c.json(await c.var.svc.getVersion(id(c.req.param("id")))));
  app.put("/api/versions/:id", async (c) =>
    c.json(await c.var.svc.saveDraft(id(c.req.param("id")), await body(c.req.raw))));
  app.post("/api/versions/:id/send", async (c) => c.json(await c.var.svc.send(id(c.req.param("id")))));
  app.post("/api/versions/:id/copy", async (c) => c.json(await c.var.svc.copy(id(c.req.param("id"))), 201));
  app.delete("/api/versions/:id", async (c) => {
    await c.var.svc.deleteVersion(id(c.req.param("id")));
    return c.body(null, 204);
  });

  app.all("/api/*", (c) => c.json({ message: "Not found" }, 404));

  // Every error reaches the browser as {"message": "..."} that is safe to show.
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ message: err.message }, err.status);
    console.error(err);
    return c.json({ message: "Something went wrong on the server. Please try again." }, 500);
  });

  return app;
}

export default createApp();
