import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { JobAnalysis, MasterCv } from "../../frontend/src/types";
import { upstream } from "./errors";
import { JobAnalysisSchema, MasterCvSchema, TailorOutputSchema, type TailorOutput } from "./schemas";

/** The three AI steps. An interface so tests can run without the API. */
export interface CvAi {
  importMaster(text: string): Promise<MasterCv>;
  analyze(master: MasterCv, jobPost: string): Promise<JobAnalysis>;
  tailor(base: MasterCv, analysis: JobAnalysis, jobPost: string, emphasis: string): Promise<TailorOutput>;
}

const SYSTEM_PROMPT = `You are Custom Vitae, an expert CV writer and recruiter who tailors a candidate's CV to one job post.

Honesty rules (never break these):
- Use only facts present in the candidate's CV. Never invent employers, titles, dates, degrees,
  certifications, tools, metrics or responsibilities.
- You may rephrase, reorder, select and shorten. Mirror the job post's terminology only where the
  candidate's experience truthfully matches it.
- If the job asks for something the CV does not show, say so; do not paper over it.
- Write in the same language as the job post.`;

export class ClaudeCvAi implements CvAi {
  private client: Anthropic | null;

  constructor(apiKey: string | undefined, private model: string) {
    this.client = apiKey ? new Anthropic({ apiKey }) : null;
  }

  importMaster(text: string) {
    return this.call(`<cv_text>
${text}
</cv_text>

Convert this CV text into the structured CV format. Copy facts and wording faithfully:
keep every role, bullet, skill, degree, project, certification and language you find.
Do not rewrite, improve, or add anything. Use empty strings or lists for missing fields.
Group skills into sensible categories if the text does not group them.`, MasterCvSchema);
  }

  analyze(master: MasterCv, jobPost: string) {
    return this.call(`<master_cv>
${JSON.stringify(master)}
</master_cv>

<job_post>
${jobPost}
</job_post>

Analyse this job post against the master CV. List its requirements with how well the CV
covers each, the keywords it uses, and realistic match scores.`, JobAnalysisSchema);
  }

  tailor(base: MasterCv, analysis: JobAnalysis, jobPost: string, emphasis: string) {
    return this.call(`<base_cv>
${JSON.stringify(base)}
</base_cv>

<job_post>
${jobPost}
</job_post>

<requirements>
${JSON.stringify(analysis.requirements)}
</requirements>

<emphasis>${emphasis || "Balanced"}</emphasis>

Propose how to tailor the base CV to this job:
- summary: rewrite it for this role (REPHRASE), or keep it (UNCHANGED).
- roles: one entry per base role (sourceIndex), keeping the base order. For each, the bullets
  to keep, most relevant first, each as a suggestion. "original" must be the exact base
  bullet text. Keep 3-5 bullets for recent relevant roles, 1-2 for older ones.
- Use CONFIRM instead of REPHRASE whenever your wording claims something the base only
  implies (for example naming a tool or practice that is not written in the base).
- Only suggest changes that genuinely help. Leave good bullets UNCHANGED.
- skills: reorder groups and items by relevance; drop clearly irrelevant ones.
- Link each suggestion to the requirement ids it helps cover.`, TailorOutputSchema);
  }

  /** One structured-output request, streamed so long answers don't hit HTTP timeouts. */
  private async call<S extends z.ZodType>(prompt: string, schema: S): Promise<z.infer<S>> {
    if (!this.client) {
      throw upstream("No Anthropic API key configured. Locally, put ANTHROPIC_API_KEY in worker/.dev.vars; " +
        "in production, run `npx wrangler secret put ANTHROPIC_API_KEY`.");
    }
    let message: Anthropic.Beta.Messages.BetaMessage;
    try {
      const stream = this.client.beta.messages.stream({
        model: this.model,
        max_tokens: 64000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: prompt }],
        output_config: { format: zodOutputFormat(schema) },
        // If a safety classifier declines, the API retries on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      message = await stream.finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        throw upstream("No valid Anthropic API key. Check the ANTHROPIC_API_KEY secret.");
      }
      if (e instanceof Anthropic.RateLimitError) {
        throw upstream("The AI service is busy right now. Please try again in a minute.");
      }
      if (e instanceof Anthropic.APIConnectionError) {
        throw upstream("Could not reach the AI service. Please try again.");
      }
      if (e instanceof Anthropic.APIError) {
        throw upstream(`The AI service returned an error (HTTP ${e.status}).`);
      }
      throw e;
    }

    if (message.stop_reason === "refusal") {
      throw upstream("The AI declined to process this request. Please review the text you provided.");
    }
    if (message.stop_reason === "max_tokens") {
      throw upstream("The AI's answer was too long and got cut off. Try a shorter CV or job post.");
    }
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw upstream("The AI returned an unreadable answer. Please try again.");
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw upstream("The AI's answer didn't have the expected shape. Please try again.");
    return parsed.data;
  }
}
