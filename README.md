# Custom Vitae

Custom Vitae tailors one master CV to each job post with AI, and keeps every version you send, per application. It runs entirely on Cloudflare: one Worker serves the app and the API, and D1 stores the data.

**Attention Conservation Notice**
For: Anyone running or deploying this app
What: What the app does, how to run it locally, and how to deploy it to Cloudflare
Action: Follow "Run Locally" to try it; read "Deploy to Cloudflare" before putting it online
Skip if: You only want the code; it is under `worker/` (API) and `frontend/` (React app)

## What It Does

You keep one **master CV** with everything you have done. For each job, you paste the post and Custom Vitae:

1. **Analyses** the post against your master CV: each requirement is Strong, Partial or Gap, with keywords and a projected match score.
2. **Tailors** a draft: the AI suggests rewrites per bullet and for the summary. You accept, keep the original, or edit each one.
3. **Versions** it: drafts autosave, and "Mark as sent & lock" freezes the exact copy an employer received. A compare view shows what changed between versions.

The AI only selects, reorders and rephrases what is in your master CV. Wording your CV only implies is marked "Confirm first", and skills you don't list are dropped.

## Before You Start

You need:

- **Node 18+**
- **A Cloudflare account** (the free plan works to start; see "Plan and Limits")
- **An Anthropic API key**: create one in the [Anthropic Console](https://console.anthropic.com) under Settings → API Keys. One tailored CV costs a few cents.

## Run Locally

1. Install dependencies:

   ```bash
   cd worker && npm install && cd ../frontend && npm install && cd ..
   ```

2. Add your API key for local use. `.dev.vars` is ignored by git:

   ```bash
   cp worker/.dev.vars.example worker/.dev.vars
   ```

   Then open `worker/.dev.vars` and replace `sk-ant-your-key` with your key.

3. Create the local database tables:

   ```bash
   cd worker && npm run db:migrate:local
   ```

4. Build the frontend and start the Worker at http://localhost:8787:

   ```bash
   npm run build:frontend && npm run dev
   ```

5. Open http://localhost:8787 and set up your **Master CV**. "Import from text" fills the form from a pasted CV.

**Working on the frontend?** Keep the Worker running and start Vite in a second terminal (`cd frontend && npm run dev`). Open http://localhost:5173; it reloads on every change and sends `/api` calls to the Worker.

**Tests** run against a throwaway local D1 database with a fake AI, so they need no key:

```bash
cd worker && npm test
```

## Deploy to Cloudflare

### Read This First: There Is No Login

The app has **no user accounts**. Anyone who can open the URL can read your CV and spend your Anthropic credit.

Put the Worker behind **Cloudflare Access** (Zero Trust → Access → Applications), allowing only your own email. Don't skip this.

### Steps

Run these from the `worker/` folder.

1. Log in to Cloudflare:

   ```bash
   npx wrangler login
   ```

2. Create the database:

   ```bash
   npx wrangler d1 create custom-vitae
   ```

   Copy the `database_id` it prints into `wrangler.jsonc`, replacing `00000000-0000-0000-0000-000000000000`.

3. Create the tables in the cloud database:

   ```bash
   npm run db:migrate:remote
   ```

4. Store your API key as a secret (it prompts for the value):

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```

5. Build and deploy. Wrangler prints the URL, e.g. `https://custom-vitae.<you>.workers.dev`:

   ```bash
   npm run deploy
   ```

6. Protect the URL with Cloudflare Access: add a self-hosted application for the Worker's hostname with a policy allowing only your email.

To redeploy after changes, run `npm run deploy` again. When `migrations/` gets a new file, run `npm run db:migrate:remote` first.

### Plan and Limits

The Free plan limits CPU time per request. Waiting for Claude doesn't count as CPU time, so it may be enough. If you see "exceeded CPU time" errors, switch to **Workers Paid** ($5/month), which allows much more.

## Reference

| Part | Tech |
|---|---|
| API | Cloudflare Worker, TypeScript, Hono |
| Database | Cloudflare D1 (SQLite), schema in `worker/migrations/` |
| AI | Anthropic TypeScript SDK, `claude-opus-5-5`, structured outputs (Zod) |
| Frontend | React 18, TypeScript, Vite, served as Worker static assets |

### Code Map

```
worker/
  wrangler.jsonc       Worker config: D1 binding, static assets, AI model
  migrations/          D1 schema
  src/index.ts         routes (Hono) and error handling
  src/service.ts       analyse, tailor, autosave, send and lock, new drafts
  src/cvLogic.ts       checks AI suggestions against your CV; stable item ids
  src/ai.ts            Claude prompts (import, analyse, tailor)
  src/schemas.ts       the shapes Claude must return
  src/db.ts            all SQL
  test/                API tests on a local D1 with a fake AI
frontend/src/
  pages/               Dashboard, MasterCv, JobPosts, NewApplication, Analysis, Editor, Versions
  components/          CvPaper (CV + inline review), MasterEditor, Layout, ui
  lib/cv.ts            scoring, final CV text, version compare (shared with the Worker)
  types.ts             API shapes (shared with the Worker)
```

### REST API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/overview` | Applications with their latest version |
| GET/PUT | `/api/master` | Read or save the master CV |
| POST | `/api/master/import` | AI: pasted text → structured master CV (not saved) |
| POST | `/api/applications` | AI: analyse a job post (text or link), create the application |
| GET/PATCH/DELETE | `/api/applications/{id}` | Details, status, delete |
| POST | `/api/applications/{id}/analysis` | Re-run the analysis |
| POST | `/api/applications/{id}/versions` | AI: tailor → new draft (`baseVersionId`, `emphasis`) |
| GET/PUT/DELETE | `/api/versions/{id}` | Read, autosave a draft, delete a draft |
| POST | `/api/versions/{id}/send` | Mark as sent and lock |
| POST | `/api/versions/{id}/copy` | New draft from any version |
