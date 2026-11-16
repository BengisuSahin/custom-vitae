/**
 * Worker bindings: the generated ones (DB) plus vars, which can differ per environment
 * (so they are plain strings here), and the secret set with `wrangler secret put`.
 */
export type Bindings = Omit<Env, "AI_MODEL" | "SIGNUP_MODE" | "ALLOWED_EMAILS" | "AI_DAILY_LIMIT"> & {
  AI_MODEL: string;
  /** "open": anyone can sign up. "closed": only ALLOWED_EMAILS (and the very first account). */
  SIGNUP_MODE: string;
  ALLOWED_EMAILS: string;
  AI_DAILY_LIMIT: string;
  ANTHROPIC_API_KEY?: string;
};

export interface User { id: number; email: string; name: string; createdAt: string }
