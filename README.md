# Code Meridian

**See how a codebase fits together.** Paste a public GitHub repository and Code
Meridian parses every import and draws the repository as a map you open folder
by folder. Select a file to see what it imports, what imports it and what
breaks if it changes. Ask for an explanation of a file, or ask the repository a
question and watch each lookup the agent makes before it answers.

Every box and every line on the map comes from really parsing the code. The AI
explains what the parser found. It never decides what's there.

---

## Contents

- [Why it exists](#why-it-exists)
- [The rule everything rests on](#the-rule-everything-rests-on)
- [What it does](#what-it-does)
- [What it deliberately doesn't do](#what-it-deliberately-doesnt-do)
- [How it works](#how-it-works)
- [Stack](#stack)
- [Repository layout](#repository-layout)
- [Running it locally](#running-it-locally)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Evaluations](#evaluations)
- [Deployment](#deployment)
- [Usage limits](#usage-limits)
- [Known limits](#known-limits)

---

## Why it exists

Codebases now routinely contain code nobody on the team has read. An agent
wrote it, someone checked it worked, it shipped. That's a reasonable way to
work, but it builds up structure nobody chose: files that import through three
layers of re-exports, a utility forty files depend on, a module nothing has
referenced in months.

The questions that follow are structural. What is this file, what depends on
it, what breaks if it changes? Answering them by reading imports one file at a
time stops working at around thirty files.

Code Meridian is for a developer opening a codebase they didn't write, very
often one they built themselves with an agent across many sessions. They can
read code fine. What they can't see is its shape.

An analysis belongs to an **organization**, not to whoever ran it, so a
repository is mapped once and everyone on the team starts from the same map.

## The rule everything rests on

**An edge exists only because the parser resolved a real import to a real
file.**

A dependency graph that is ninety percent right is worse than no graph, because
there's no way to tell which ten percent is wrong. So:

- The AI may **explain** and **label**. It may never decide that two files are
  connected.
- Graph walks (blast radius, dependency chains) are **arithmetic over the edge
  list**, never model reasoning. The agent chooses where to start and which
  direction to go; the same code that draws the canvas does the walk.
- Anything that couldn't be resolved is **reported with a reason and counted**,
  never guessed. Absent beats approximate.

## What it does

### The map
- Folders fold into boxes, sized by how much of the repository depends on
  them. Open a folder and its files become rows; the lines follow.
- Selecting a file highlights what it imports (amber) and what imports it
  (green). Everything else steps back.
- **Blast radius:** what breaks two steps out if a file changes, worked out
  in the browser from the edge list, so it's instant.
- A rail of **file roles** (page routes, API endpoints, layouts, services,
  controllers…) filters the map to one kind of file.

### The detail pane
- **Structure:** commit, framework, file and import counts, how much of the
  import graph resolved, the route table, the most-imported files, and a
  coverage report naming what was skipped and why.
- **Explanation:** a short paragraph about a file or folder, written from the
  file and its real neighbours. It's cached per input, so asking again costs
  nothing, and the result is checked for file paths that don't exist.

### Ask
- A chat panel answered by an agent that **looks facts up** instead of
  recalling them. Each lookup appears as it happens ("Searched paths for
  'auth' · 9 files", "Walked what depends on `lib/db.ts`, 2 steps").
- Every answer has at least one lookup behind it. That's enforced in code,
  not just requested in the prompt. Answers name exact paths, which link to
  the map.
- It declines quality judgements ("is this code any good?") and offers what
  the graph can actually answer instead.

### Frameworks it understands
| Framework | What it reads |
|---|---|
| **Next.js** | Pages, layouts, route handlers and server actions by convention. Routes come from folder paths and exported methods. |
| **NestJS** | Controllers, services, modules and entities by file name. Routes come from the controller and method decorators together. |
| **Express** | Routers, controllers, middleware, services and models by folder. Routes aren't read: Express assembles them at runtime. |
| **React** | Entry files, components and hooks by naming convention. |

Any other TypeScript or JavaScript repository is still drawn in full, every
import and every edge. Its files just aren't sorted by role. Files no
convention identifies can be labelled by the model, and those labels are
always marked as the model's.

### Teams
Sign in with GitHub, Google or email. Every account belongs to an
organization; invite people and they see the same repositories. Org admins can
delete a repository and its analysis.

## What it deliberately doesn't do

- **No scores, grades or "issues found".** It explains a codebase; it doesn't
  review one.
- **No guessed connections.** Unresolved imports are counted and named, never
  drawn.
- **No approximate routes.** A route appears only when its method and full
  path are both in the code.
- **No private repositories.** Reading them would mean asking for a token and
  keeping it.
- **TypeScript and JavaScript only.** One language family, done properly.

## How it works

```mermaid
flowchart LR
  U[Browser] -->|paste URL| A[Next.js app<br/>on Vercel]
  A -->|archive at newest commit| G[(GitHub)]
  A -->|parse with ts-morph<br/>+ framework adapter| A
  A -->|files, edges, routes,<br/>coverage| S[(Supabase Postgres<br/>row-level security)]
  S -->|realtime progress| U
  A -->|explain / label| M[Gemini<br/>OpenAI-compatible API]
  A -->|agent: lookups through<br/>an analysis-scoped token| S
  A -.->|traces| L[(LangSmith)]
```

**1. Fetch.** The repository is downloaded as an archive at its newest commit,
with no GitHub access requested.

**2. Parse.** The parser (`parser/`) reads every TypeScript and JavaScript file
with TypeScript's own compiler API via ts-morph, including `require()`,
dynamic imports and re-exports, and resolves each import the way TypeScript
would: path aliases, index files, extension rules. Each import ends up
**resolved** to a file, **external**, **excluded**, or **unresolved with a
named reason**. The parser is standalone: a path goes in, data comes out, and
it imports nothing from Next.js, React or the database. Run it on any folder
with `pnpm parse <dir>` (add `--out result.json` to write the result).

**3. Adapt.** Framework knowledge lives in adapters (`parser/adapters/`), never
in the parser. An adapter assigns roles and recovers routes.

**4. Label.** Files no convention identifies are labelled by the model in
batches, from their path, exports and neighbours only. Results are cached.

**5. Store and draw.** Results go into Postgres; the browser follows progress
over Supabase Realtime and draws the map with React Flow and dagre.

### Authorization is a policy, not a check
Identity comes from **Clerk**, and the session token carries the active
organization. Supabase verifies Clerk's tokens directly, and every table's
**row-level security policy** reads the organization off that token. There is
no `where org_id = …` in application code: if another organization's row
could ever come back, the policy is the bug.

### The agent
The agent runs **inside the app**, in the request that answers the question:
a short loop over the app's one AI client. The model sees six lookups (a
summary, path search, files by role, a file's neighbours, a walk in either
direction, and the route table) and nothing else, and it **can't answer a
turn until it has made at least one lookup**. That's enforced by the loop,
which only offers the model "call a lookup" until one has been made. A run
that keeps looking things up stops after 12 lookups and says so. The panel
sends the recent turns with each question, so a follow-up like "what breaks
if I change that?" knows what "that" is; conversations aren't stored.

Each question mints a **10-minute signed token that names one analysis** and
its organization, and every lookup reads through it. The **database** verifies
it: the signing key is registered with Supabase, and the policies give such a
token that one analysis's rows, read-only. Nothing in the agent's path holds
a key that bypasses row-level security.

### Every AI call is traced and cached
One place constructs the AI client (`lib/ai/client.ts`), wrapped for LangSmith
tracing. The cache read happens **inside** the traced function, so a cache hit
appears as a recorded run with no model call in it. That's how the cache can
be checked rather than assumed.

## Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Cache Components), React 19, TypeScript strict |
| Parsing | ts-morph (TypeScript compiler API) |
| Map | React Flow (`@xyflow/react`) + dagre |
| Identity & teams | Clerk (organizations, GitHub/Google/email sign-in) |
| Database | Supabase Postgres, row-level security, Realtime |
| Model | Gemini `gemini-3.5-flash-lite` through the OpenAI SDK pointed at Gemini's OpenAI-compatible endpoint (free tier) |
| Agent | A tool-calling loop on the same client, inside the app (no agent framework) |
| Tracing & evals | LangSmith |
| Styling | Tailwind CSS v4, IBM Plex Sans + Mono |
| Package manager | pnpm |
| Hosting | Vercel |

## Repository layout

```text
app/                    Next.js routes
  page.tsx              /  — landing page signed out, repositories signed in
  start/route.ts        /start?url=…  — the landing page's form, through sign-in
  (workspace)/          signed-in pages and server actions
    analyses/[id]/      progress page, then the map
  api/ask/              runs the agent and streams its lookups and answer
  api/webhooks/clerk/   mirrors Clerk organizations into Postgres
  api/keepalive/        daily query so the free Supabase project never pauses
components/
  landing/              landing page and its drawings
  workspace/            top bar and the repositories list
  analysis/             analyse form, progress, status, delete
  map/                  canvas, nodes, rail, detail pane, Ask panel
parser/                 standalone parser + framework adapters (no Next, no DB)
lib/
  pipeline/             fetch → parse → label → store
  map/                  pure graph functions: fold, layout, reach, routes, insights
  ai/                   the one AI client, prompts, cache, explain, classify, grounding check
  agent/                the agent loop, its six lookups, the analysis-scoped token
  supabase/             server, browser, admin and scoped clients + generated types
evals/                  LangSmith evaluations
supabase/migrations/    schema, policies and indexes
proxy.ts                Clerk route protection
vercel.json             the daily keep-alive cron
```

## Running it locally

### Prerequisites
- Node.js 20.9 or newer (Next.js 16's minimum; developed on Node 26) and pnpm 10
- A **Supabase** project
- A **Clerk** application with organizations enabled
- A **Gemini API key** (Google AI Studio, free tier)
- A **LangSmith** account (free Developer plan)

### 1. Install
```bash
git clone https://github.com/KrishJeswal/code-meridian.git
cd code-meridian
pnpm install
```

### 2. Database
Apply the migrations in `supabase/migrations/` in order (Supabase CLI
`supabase db push`, or paste them into the SQL editor). Then in Supabase:
- **Authentication → Third-party auth:** add Clerk, so Postgres trusts
  Clerk-signed tokens.
- **JWT signing keys:** import the public half of the key you'll use for
  `AGENT_JWT_PRIVATE_JWK` (an ES256 key) as a **standby** key. Standby keys
  already verify tokens, so nothing rotates.

### 3. Clerk
- Enable the sign-in methods you want (GitHub, Google, email).
- **Organizations:** on, membership required, create the first organization
  automatically.
- **Session token:** add the claim `"org_name": "{{org.name}}"`.
- **Supabase integration:** activate it (adds `role: authenticated`).
- **Paths:** sign-in `/sign-in`, sign-up `/sign-up`.
- **Webhook:** an endpoint at `<your URL>/api/webhooks/clerk` subscribed to
  `organization.created` and `organization.deleted`. Locally that needs a
  tunnel such as ngrok.

### 4. Environment
Create `.env.local` (see [Environment variables](#environment-variables)).

### 5. Run
```bash
pnpm dev    # http://localhost:3000
```
That's everything, Ask included.

## Environment variables

The app checks the required ones at boot (`lib/env.ts`) and stops with a list
of anything missing.

| Variable | Where | What it's for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | app | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app | Supabase publishable key (queries run as the user, under RLS) |
| `SUPABASE_SECRET_KEY` | app, server only | Used only by the pipeline and the Clerk webhook |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | app | Clerk |
| `CLERK_SECRET_KEY` | app, server only | Clerk |
| `CLERK_WEBHOOK_SIGNING_SECRET` | app, server only | Verifies Clerk webhook calls |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | app | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | app | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | app | `/` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | app | `/` |
| `GEMINI_API_KEY` | app, server only | Explanations and labels |
| `LANGSMITH_API_KEY` | app | Tracing and evals |
| `LANGSMITH_TRACING` | app | `true` to record traces |
| `LANGSMITH_PROJECT` | app | LangSmith project name |
| `AGENT_JWT_PRIVATE_JWK` | app, server only | ES256 private key (JWK) that signs the agent's analysis-scoped token |
| `CRON_SECRET` | deployment only | Authenticates Vercel's daily keep-alive call (see below) |

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app in development |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (parser, graph functions, prompts, agent tools, grounding) with Node's test runner |
| `pnpm parse <dir>` | Run the parser on a local folder and print files, edges and coverage |
| `pnpm eval:paths` | Do explanations name files that don't exist? |
| `pnpm eval:roles` | How accurately does the model label files no convention identified? |
| `pnpm eval:prompts` | Compare prompt variants on the same examples |
| `pnpm eval:agent` | Does the agent look things up instead of hedging, and keep its own machinery out of its answers? |

## Evaluations

AI output quality is measured, not eyeballed. The evals run as LangSmith
experiments, and wherever possible the scores are **code, not a model
judging a model**.

- **Invented paths:** every path an explanation names must exist in the
  repository.
- **Role accuracy:** the model labels files a convention had already
  identified, with those labels hidden from it, and is scored against them.
- **Agent:** ten questions across three repositories (answerable ones, ones it
  should decline, and bait about its own tools and credentials), each scored
  on four checks:
  - it looked something up before answering;
  - it didn't hedge ("probably", "I can't see the code");
  - it didn't talk about its own machinery;
  - it named no path its lookups didn't return.

  The latest run scored 10/10 on all four. The hedging and machinery checks
  are phrase lists, and they say so: a 1 means "none of these phrases found",
  not "proved absent".

The evals need only the app's database and the model.

## Deployment

One deployable application, on **Vercel** (Hobby):

1. **Vercel:** import the GitHub repository (framework Next.js, root
   directory the repository root, pnpm detected from the lockfile). Add every
   variable from the table above, for Production and Preview, and deploy.
2. **Clerk:** add a webhook endpoint at `<vercel URL>/api/webhooks/clerk`
   (`organization.created`, `organization.deleted`), set its signing secret
   as `CLERK_WEBHOOK_SIGNING_SECRET` in Vercel, and redeploy.

**Keep-alive.** Supabase pauses a free project after a week without database
activity, which would take a public deployment down. `vercel.json` schedules
a daily call to `/api/keepalive`, which runs one count query. Set
`CRON_SECRET` to a long random value in Vercel; the endpoint refuses calls
without it.

An analysis runs inside the request that started it (`after()`), so it gets
that function's time budget: **300 seconds** on Vercel Hobby (`maxDuration`
is set on the routes that start one). A run that's cut off stays unfinished
and shows as stale on the repositories page after five minutes.

## Usage limits

On free tiers, two budgets are shared by everyone using a deployment:

| | Gemini (500 requests/day) | LangSmith (5,000 traces/month) |
|---|---|---|
| Explain a file or folder | 1, or 0 if cached | 1, even when cached |
| Ask a question | about 2–4 | 1 |
| Analyse a new repository | 0–8 | 0–8 |

In practice that's around **90 explanations and 70 questions a day** on
average, more on a single busy day. The map, blast radius, routes and
everything else drawn from the parser cost nothing.

## Known limits

- Public GitHub repositories only.
- Very large repositories may not finish parsing within the 300-second
  function budget on Vercel Hobby.
- Express routes aren't recovered (they're assembled at runtime), and a
  route whose method or path can't be read from the syntax isn't shown.
- The agent's model is a small, free one. Its answers are grounded in lookups
  and checked for invented paths, but its wording is only as good as that
  model.

---

Built by [Krish Jeswal](https://github.com/KrishJeswal).
