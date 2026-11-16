# Custom Vitae

Custom Vitae tailors one master CV to each job post with AI, and keeps every version you send, per application.

**Attention Conservation Notice**
For: Anyone running or deploying this app
What: What the app does, how to run it locally, and how to host it on Cloudflare
Action: Follow "Run Locally" to try it; read "Deploy" before putting it online
Skip if: You only want the code; it is under `backend/` and `frontend/`

## What It Does

You keep one **master CV** with everything you have done. For each job, you paste the post and Custom Vitae:

1. **Analyses** the post against your master CV: each requirement is Strong, Partial or Gap, with keywords and a projected match score.
2. **Tailors** a draft: the AI suggests rewrites per bullet and for the summary. You accept, keep the original, or edit each one.
3. **Versions** it: drafts autosave, and "Mark as sent & lock" freezes the exact copy an employer received. A compare view shows what changed between versions.

The AI only selects, reorders and rephrases what is in your master CV. Wording your CV only implies is marked "Confirm first", and skills you don't list are dropped.

## Before You Start

You need:

- **Java 21+** and **Maven 3.9+** for the backend
- **Node 18+** for the frontend
- **An Anthropic API key**: create one in the [Anthropic Console](https://console.anthropic.com) under Settings → API Keys. One tailored CV costs a few cents.

## Run Locally

1. Start the backend on port 8080. Put the key on the same line as the command:

   ```bash
   cd backend && ANTHROPIC_API_KEY=sk-ant-your-key mvn spring-boot:run
   ```

2. Start the frontend on port 5173 in a second terminal:

   ```bash
   cd frontend && npm install && npm run dev
   ```

3. Open http://localhost:5173 and set up your **Master CV**. "Import from text" fills the form from a pasted CV.

4. Click **New application**, paste a job post, and follow the three steps.

Your data is stored in an H2 database file in `backend/data/`, which git ignores.

Backend tests mock the AI, so they need no API key:

```bash
cd backend && mvn test
```

## Deploy

### Read This First: There Is No Login

The app has **no user accounts**. Anyone who can open the site can read your CV and spend your Anthropic credit.

Put both the site and the API behind **Cloudflare Access** (Zero Trust → Access → Applications), allowing only your own email. Don't skip this.

### How the Pieces Fit

- **Frontend:** a static React site. It runs on **Cloudflare Pages**.
- **Backend:** a Java server. Cloudflare Pages and Workers cannot run Java. Run it as a container, either on **Cloudflare Containers** or on any container host (Render, Fly.io, Railway).
- **Database:** H2 writes to a local file, so you need a **persistent disk** at `/app/data`. Without one, data is lost on every restart. Cloudflare Containers' disk is not persistent, so there you'd need an external database (PostgreSQL support isn't built in yet).

### Step 1: Deploy the Backend

The backend has a `Dockerfile`. Build and run it on your container host with these environment variables:

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key (store it as a secret) |
| `CUSTOMVITAE_ALLOWED_ORIGINS` | Your Pages URL, e.g. `https://custom-vitae.pages.dev` |

Mount a persistent volume at `/app/data`. Note the backend's public URL, for example `https://api.your-domain.com`.

### Step 2: Deploy the Frontend on Cloudflare Pages

In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and pick this repository. Use these settings:

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable | `VITE_API_BASE_URL` = your backend URL, no trailing slash |

`frontend/public/_redirects` sends every path to `index.html`, so links like `/versions/3/edit` work on reload.

### Step 3: Protect Both With Cloudflare Access

Add one Access application for the Pages domain and one for the backend domain, each allowing only your email.

## Reference

| Part | Tech |
|---|---|
| Backend | Java 21, Spring Boot 3.5, Spring Data JPA, H2 |
| AI | Anthropic Java SDK, `claude-opus-5-5`, structured outputs |
| Frontend | React 18, TypeScript, Vite, React Router, plain CSS |

### Code Map

```
backend/src/main/java/com/customvitae/
  cv/           MasterCv, VersionContent (suggestions + decisions), JobAnalysis
  ai/           ClaudeCvAi (import, analyse, tailor prompts), JobPostFetcher
  master/       master CV storage and API
  application/  applications, versions, send and lock
  web/          error handling, CORS
frontend/src/
  pages/        Dashboard, MasterCv, JobPosts, NewApplication, Analysis, Editor, Versions
  components/   CvPaper (CV + inline review), MasterEditor, Layout, ui
  lib/cv.ts     scoring, final CV text, version compare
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
