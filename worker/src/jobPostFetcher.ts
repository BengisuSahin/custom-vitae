import { badRequest, upstream } from "./errors";

const MAX_REDIRECTS = 4;
const MAX_CHARS = 30_000;

/** Reads a job post's text from a public page. Pages that need JavaScript fail; then the user pastes the text. */
export async function fetchJobPostText(url: string): Promise<string> {
  let target = parseUrl(url);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    requirePublicHost(target);
    let res: Response;
    try {
      res = await fetch(target.toString(), {
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; CustomVitae/1.0)", Accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw upstream("Could not open the job post link. Paste the text instead.");
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("Location");
      if (!loc) throw upstream("The job post link redirected nowhere.");
      target = parseUrl(new URL(loc, target).toString());
      continue;
    }
    if (!res.ok) throw upstream(`Could not open the job post link (HTTP ${res.status}). Paste the text instead.`);
    const text = htmlToText(await res.text());
    if (text.length < 200) {
      throw upstream("Couldn't read the job post from that page (it probably needs JavaScript). Paste the text instead.");
    }
    return text.slice(0, MAX_CHARS);
  }
  throw upstream("The job post link redirected too many times. Paste the text instead.");
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t\f\v\r]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseUrl(url: string): URL {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
    return u;
  } catch {
    throw badRequest("That doesn't look like a web link. Use a full https:// address.");
  }
}

/** Blocks obvious local and private-network addresses. */
function requirePublicHost(u: URL) {
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateHost =
    h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^169\.254\./.test(h) || /^0\./.test(h) || h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h);
  if (privateHost) throw badRequest("Links to local or private network addresses are not allowed.");
}
