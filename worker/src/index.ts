import { Hono } from "hono";
import { ClaudeCvAi, type CvAi } from "./ai";
import { Auth, isSameOrigin, toUser } from "./auth";
import { Db, type UserRow } from "./db";
import type { Bindings } from "./env";
import { HttpError, forbidden, unauthorized } from "./errors";
import { fetchJobPostText } from "./jobPostFetcher";
import { Service } from "./service";

type App = { Bindings: Bindings; Variables: { svc: Service; user: UserRow } };

/**
 * The API. Static files (the React app) are served by Workers Assets; only /api/* reaches this code.
 * `makeAi` lets tests swap in a fake AI.
 */
export function createApp(makeAi: (env: Bindings) => CvAi = (env) => new ClaudeCvAi(env.ANTHROPIC_API_KEY, env.AI_MODEL)) {
  const app = new Hono<App>();

  const id = (raw: string) => Number(raw);
  const body = async <T>(req: Request): Promise<T | null> => {
    try { return (await req.json()) as T; } catch { return null; }
  };

  // Changes must come from this site and be JSON, so other websites can't act on a signed-in user's behalf.
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      if (!isSameOrigin(c.req.raw)) throw forbidden("Request blocked: it came from another website.");
      if (!(c.req.header("Content-Type") ?? "").startsWith("application/json")) {
        throw forbidden("Request blocked: expected JSON.");
      }
    }
    c.header("Cache-Control", "no-store");
    await next();
  });

  /* ---------------- accounts ---------------- */

  app.get("/api/auth/config", async (c) => c.json({ signupAvailable: await new Auth(c).signupAvailable() }));

  app.get("/api/auth/me", async (c) => {
    const user = await new Auth(c).currentUser();
    if (!user) throw unauthorized();
    return c.json(toUser(user));
  });

  app.post("/api/auth/signup", async (c) => c.json(await new Auth(c).signup(await body(c.req.raw)), 201));
  app.post("/api/auth/login", async (c) => c.json(await new Auth(c).login(await body(c.req.raw))));
  app.post("/api/auth/logout", async (c) => {
    await new Auth(c).logout();
    return c.body(null, 204);
  });

  /* ---------------- everything else needs a signed-in user ---------------- */

  app.use("/api/*", async (c, next) => {
    if (c.req.path.startsWith("/api/auth/") && c.req.path !== "/api/auth/account") return next();
    const user = await new Auth(c).currentUser();
    if (!user) throw unauthorized();
    c.set("user", user);
    c.set("svc", new Service({
      db: new Db(c.env.DB),
      ai: makeAi(c.env),
      fetchJobPost: fetchJobPostText,
      userId: user.id,
      aiDailyLimit: Number(c.env.AI_DAILY_LIMIT) || 30,
    }));
    await next();
  });

  app.delete("/api/auth/account", async (c) => {
    await new Auth(c).deleteAccount(c.var.user, await body(c.req.raw));
    return c.body(null, 204);
  });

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
