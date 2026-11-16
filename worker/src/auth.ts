import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { hashPassword, newSessionToken, sha256, verifyPassword } from "./crypto";
import { Db, type UserRow } from "./db";
import type { Bindings, User } from "./env";
import { badRequest, conflict, forbidden, tooMany, unauthorized } from "./errors";

export const SESSION_COOKIE = "cv_session";
const SESSION_DAYS = 30;
const LOGIN_WINDOW_MIN = 15;
const MAX_FAILED_LOGINS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Verifying against this when the email is unknown keeps response times the same either way.
const DUMMY_HASH = "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export const toUser = (u: UserRow): User => ({ id: u.id, email: u.email, name: u.name, createdAt: u.created_at });

// Any route context works; only env, cookies and the request URL are used.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = Context<{ Bindings: Bindings; Variables: any }>;

export class Auth {
  private db: Db;

  constructor(private c: Ctx) {
    this.db = new Db(c.env.DB);
  }

  /** Whether the sign-up form should be offered. */
  async signupAvailable(): Promise<boolean> {
    return this.c.env.SIGNUP_MODE === "open" || this.allowedEmails().length > 0 || (await this.db.countUsers()) === 0;
  }

  async signup(body: { email?: string; password?: string; name?: string } | null): Promise<User> {
    const email = normalizeEmail(body?.email);
    const password = body?.password ?? "";
    const name = (body?.name ?? "").trim().slice(0, 100);
    if (password.length < 8) throw badRequest("Use a password of at least 8 characters.");
    if (password.length > 200) throw badRequest("That password is too long.");

    const firstUser = (await this.db.countUsers()) === 0;
    const allowed = this.c.env.SIGNUP_MODE === "open" || firstUser || this.allowedEmails().includes(email);
    if (!allowed) throw forbidden("Sign-ups are invite-only. Ask the owner to add your email.");
    if (await this.db.getUserByEmail(email)) throw conflict("An account with this email already exists. Sign in instead.");

    const id = await this.db.insertUser(email, name, await hashPassword(password));
    // The first account takes over data saved before accounts existed.
    if (firstUser) await this.db.claimUnownedData(id);
    await this.startSession(id);
    return toUser((await this.db.getUser(id))!);
  }

  async login(body: { email?: string; password?: string } | null): Promise<User> {
    const email = normalizeEmail(body?.email);
    const password = body?.password ?? "";
    const windowStart = new Date(Date.now() - LOGIN_WINDOW_MIN * 60_000).toISOString();
    if ((await this.db.failedLogins(email, windowStart)) >= MAX_FAILED_LOGINS) {
      throw tooMany(`Too many attempts. Wait ${LOGIN_WINDOW_MIN} minutes and try again.`);
    }
    const user = await this.db.getUserByEmail(email);
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      await this.db.recordFailedLogin(email, windowStart);
      throw unauthorized("Email or password is incorrect.");
    }
    await this.db.clearFailedLogins(email);
    await this.db.deleteExpiredSessions(user.id);
    await this.startSession(user.id);
    return toUser(user);
  }

  async logout() {
    const token = getCookie(this.c, SESSION_COOKIE);
    if (token) await this.db.deleteSession(await sha256(token));
    deleteCookie(this.c, SESSION_COOKIE, { path: "/" });
  }

  /** The signed-in user, or null. */
  async currentUser(): Promise<UserRow | null> {
    const token = getCookie(this.c, SESSION_COOKIE);
    if (!token) return null;
    return this.db.sessionUser(await sha256(token));
  }

  async deleteAccount(user: UserRow, body: { password?: string } | null) {
    if (!(await verifyPassword(body?.password ?? "", user.password_hash))) {
      throw unauthorized("That password is incorrect.");
    }
    await this.db.deleteUser(user.id);
    deleteCookie(this.c, SESSION_COOKIE, { path: "/" });
  }

  private async startSession(userId: number) {
    const { token, hash } = await newSessionToken();
    const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await this.db.insertSession(hash, userId, expires.toISOString());
    setCookie(this.c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure: new URL(this.c.req.url).protocol === "https:",
      sameSite: "Lax",
      path: "/",
      expires,
    });
  }

  private allowedEmails(): string[] {
    return (this.c.env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  }
}

function normalizeEmail(raw: string | undefined): string {
  const email = (raw ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw badRequest("Enter a valid email address.");
  return email;
}

/**
 * Blocks state-changing requests sent from other websites (CSRF).
 * Same-site requests and local development (localhost on any port) are allowed.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("Origin");
  if (!origin) return true; // not sent by browsers for same-origin GETs; non-browser clients have no cookies to abuse
  try {
    const o = new URL(origin);
    const u = new URL(req.url);
    if (o.host === u.host) return true;
    const local = (h: string) => h === "localhost" || h === "127.0.0.1";
    return local(o.hostname) && local(u.hostname);
  } catch {
    return false;
  }
}
