import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/meridian-mark";
import { MapFigure, PipelineFigure, ReachFigure } from "./figures";

// The signed-out page at / (phase 13). Same tokens, type and components as
// the product; dark only (D-051), so there is no theme control. Every claim
// here can be checked within a minute of clicking through (D-054).

const column = "mx-auto w-full max-w-[1140px] px-6";
const h2 = "text-[clamp(1.75rem,3.2vw,2.5rem)] font-semibold leading-[1.1] tracking-[-0.025em]";
const lede = "text-[15px] leading-relaxed text-text-muted";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    // One screen per section, under the sticky header; content centred.
    // min-h, not h: on a phone the content outgrows the screen.
    <section className="flex min-h-[calc(100svh-3.5rem)] items-center border-t border-border py-16">
      <div className={column}>
        <h2 className={h2}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

function HeroForm() {
  // A plain form, no script: GET /start carries the URL through sign-in
  // and then into the analysis (D-053).
  return (
    <form action="/start" method="get" className="mt-10 flex max-w-[34rem] flex-col gap-2 sm:flex-row">
      <label htmlFor="hero-url" className="sr-only">
        Public GitHub repository URL
      </label>
      <input
        id="hero-url"
        name="url"
        type="text"
        required
        spellCheck={false}
        autoComplete="off"
        placeholder="github.com/owner/repository"
        className="h-11 min-w-0 rounded-lg sm:flex-1 border border-border-strong bg-surface-sunken px-3.5 font-mono text-base sm:text-sm placeholder:text-text-faint focus:border-accent focus:outline-none"
      />
      <button type="submit" className="h-11 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-contrast hover:brightness-110">
        Draw the map
      </button>
    </form>
  );
}

const STEPS = [
  {
    title: "Fetch",
    body: "Downloads the repository as an archive at its newest commit. It never asks for access to your GitHub account.",
  },
  {
    title: "Parse",
    body: "Reads every TypeScript and JavaScript file with TypeScript's own parser, including require(), and resolves each import the way TypeScript would.",
  },
  {
    title: "Account for everything",
    body: "Each import ends up resolved to a file, external, excluded, or unresolved with a named reason. When part of the graph is missing, the map says how much.",
  },
  {
    title: "Draw",
    body: "Stores the result and draws it. The progress page names each stage as it happens.",
  },
];

const FRAMEWORKS = [
  { name: "Next.js", reads: "Pages, layouts, route handlers and server actions by convention. Routes come from folder paths and exported methods." },
  { name: "NestJS", reads: "Controllers, services, modules and entities by file name. Routes come from the controller and method decorators together." },
  { name: "Express", reads: "Routers, controllers, middleware, services and models by folder. Routes aren't read: Express assembles them at runtime." },
  { name: "React", reads: "Entry files, components and hooks by naming convention." },
];

export function Landing() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/80 backdrop-blur">
        <div className={`${column} flex h-14 items-center justify-between`}>
          <Wordmark />
          <Link href="/sign-in" className="rounded-md border border-border-strong px-3 py-1.5 text-xs font-medium hover:border-text-faint hover:bg-surface-hover">
            Sign in
          </Link>
        </div>
      </header>

      <main>
        <section className={`${column} grid min-h-[calc(100svh-3.5rem)] items-center gap-16 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-20`}>
          <div>
            <h1 className="text-[clamp(2.5rem,5.6vw,4.5rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              See how a codebase fits together.
            </h1>
            <p className={`${lede} mt-6 max-w-[46ch]`}>
              Paste a public GitHub repository. Code Meridian parses every import and draws the repository as a map you open
              folder by folder. Every line on it is an import that exists.
            </p>
            <HeroForm />
          </div>
          {/* A soft pool of the accent behind the drawing: the one place the
              page uses atmosphere, so the map reads as the subject. */}
          <div className="relative">
            <div aria-hidden className="pointer-events-none absolute inset-[-10%] rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_14%,transparent),transparent)]" />
            <div className="relative rounded-2xl border border-border bg-surface-raised/60 p-4 sm:p-6">
              <MapFigure />
            </div>
          </div>
        </section>

        <Section title="What it does">
          <div className="mt-12 grid items-center gap-16 lg:grid-cols-2 lg:gap-20">
            <div className={`${lede} flex max-w-[46ch] flex-col gap-5`}>
              <p>Folders fold into boxes, sized by how much depends on them. Open one and its files become rows; the lines follow.</p>
              <p>Select a file to see what it imports, what imports it, and what breaks two steps out if it changes.</p>
              <p>
                Ask for an explanation and get one written from the file and its real neighbours. Ask a question and watch each
                lookup it makes before it answers.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface-raised/60 p-4 sm:p-6">
              <ReachFigure />
            </div>
          </div>
        </Section>

        <Section title="How it works">
          <div className="mt-12 grid items-stretch gap-6 lg:grid-cols-2">
            {/* A real sequence, so it's numbered. */}
            <ol className="grid gap-3 sm:grid-cols-2">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised/60 p-5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border-strong font-mono text-[11px] text-text-muted">{i + 1}</span>
                    <h3 className="text-[15px] font-medium">{s.title}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
            <div className="flex items-center rounded-2xl border border-border bg-surface-raised/60 p-4 sm:p-6">
              <PipelineFigure />
            </div>
          </div>
        </Section>

        <Section title="Frameworks it understands">
          <dl className="mt-12 grid gap-3 sm:grid-cols-2">
            {FRAMEWORKS.map((f) => (
              <div key={f.name} className="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised/60 p-5">
                <dt className="font-mono text-sm font-medium text-text">{f.name}</dt>
                <dd className="text-sm leading-relaxed text-text-muted">{f.reads}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-sm text-text-muted">
            Any other TypeScript or JavaScript repository is still drawn in full, every import and every edge; its files just
            aren&apos;t sorted by role.
          </p>
        </Section>
      </main>

      <footer className="border-t border-border py-10">
        <div className={`${column} flex flex-col gap-3 text-xs text-text-faint sm:flex-row sm:items-center sm:justify-between`}>
          <span>Code Meridian reads public repositories only and asks for no access to your GitHub account.</span>
          <Link href="/sign-in" className="text-text-muted hover:text-text">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
