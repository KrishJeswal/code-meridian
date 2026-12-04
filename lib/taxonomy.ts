// The rail's categories per framework, kept apart from the adapters so a
// browser component can read them without pulling in the parser. A test
// holds this list and each adapter's roles to the same set.
//
// Order is reading order and never changes: what a request reaches first,
// then the layers behind it, then plumbing.

export interface Category {
  role: string;
  // The rail's heading for the group.
  label: string;
  // What one file of it is, for a file's own "Kind".
  one: string;
}

export const FRAMEWORK_NAMES: Record<string, string> = {
  nextjs: "Next.js",
  nestjs: "NestJS",
  express: "Express",
  react: "React",
  none: "None detected",
};

const PLUMBING: Category[] = [
  { role: "config", label: "Config", one: "Config file" },
  { role: "test", label: "Tests", one: "Test" },
];

export const CATEGORIES: Record<string, readonly Category[]> = {
  nextjs: [
    { role: "page", label: "Page routes", one: "Page route" },
    { role: "route", label: "API endpoints", one: "API endpoint" },
    { role: "server-action", label: "Server actions", one: "Server actions file" },
    { role: "layout", label: "Layouts", one: "Layout" },
    { role: "boundary", label: "Boundaries", one: "Boundary" },
    { role: "metadata", label: "Metadata files", one: "Metadata file" },
    { role: "component", label: "Components", one: "Component" },
    { role: "hook", label: "Hooks", one: "Hook" },
    { role: "middleware", label: "Middleware", one: "Middleware" },
    { role: "instrumentation", label: "Instrumentation", one: "Instrumentation" },
    ...PLUMBING,
  ],
  nestjs: [
    { role: "controller", label: "Controllers", one: "Controller" },
    { role: "resolver", label: "Resolvers", one: "Resolver" },
    { role: "gateway", label: "Gateways", one: "Gateway" },
    { role: "service", label: "Services", one: "Service" },
    { role: "module", label: "Modules", one: "Module" },
    { role: "entity", label: "Entities", one: "Entity" },
    { role: "dto", label: "DTOs", one: "DTO" },
    { role: "guard", label: "Guards", one: "Guard" },
    { role: "interceptor", label: "Interceptors", one: "Interceptor" },
    { role: "pipe", label: "Pipes", one: "Pipe" },
    { role: "filter", label: "Filters", one: "Filter" },
    { role: "middleware", label: "Middleware", one: "Middleware" },
    { role: "strategy", label: "Strategies", one: "Strategy" },
    { role: "decorator", label: "Decorators", one: "Decorator" },
    { role: "bootstrap", label: "Bootstrap", one: "Bootstrap" },
    ...PLUMBING,
  ],
  express: [
    { role: "router", label: "Routers", one: "Router" },
    { role: "controller", label: "Controllers", one: "Controller" },
    { role: "middleware", label: "Middleware", one: "Middleware" },
    { role: "validator", label: "Validators", one: "Validator" },
    { role: "service", label: "Services", one: "Service" },
    { role: "model", label: "Models", one: "Model" },
    { role: "view", label: "Views", one: "View" },
    { role: "entry", label: "Entry files", one: "Entry file" },
    ...PLUMBING,
  ],
  react: [
    { role: "entry", label: "Entry files", one: "Entry file" },
    { role: "component", label: "Components", one: "Component" },
    { role: "hook", label: "Hooks", one: "Hook" },
    ...PLUMBING,
  ],
  none: PLUMBING,
};

// Why a framework's route table is empty by design, rather than because
// nothing could be read.
export const NO_ROUTES: Record<string, string> = {
  express: "Express routes are assembled at runtime from routers, variables and middleware, so none are read.",
  react: "A React app has no server routes.",
  none: "No framework detected, so no routes are read.",
};

// Roles the model may give a file no convention identified, shown as their
// own group so convention's counts stay exact. Never a routable role.
export const MODEL_CATEGORIES: readonly Category[] = [
  { role: "service", label: "Services", one: "Service" },
  { role: "repository", label: "Repositories", one: "Repository" },
  { role: "model", label: "Models", one: "Model" },
  { role: "util", label: "Utilities", one: "Utility" },
  { role: "config", label: "Config", one: "Config file" },
  { role: "component", label: "Components", one: "Component" },
  { role: "hook", label: "Hooks", one: "Hook" },
];

export const MODEL_KEY = "model:";

export const UNCLASSIFIED = "Unclassified";

export interface RailRow {
  // The filter key: a convention role, `model:<role>`, or null for files
  // nothing identified.
  role: string | null;
  label: string;
  count: number;
  // Set on the first model row, so the rail can head the group.
  group?: "model";
}

// Every category of the framework, in its fixed place, even at zero. A
// stored role the taxonomy doesn't know (an analysis from an older parser)
// is listed after them under its own name, never dropped. Unclassified is
// always last.
export function railRows(adapter: string, roles: readonly (string | null)[]): RailRow[] {
  const counts = new Map<string | null, number>();
  for (const r of roles) counts.set(r, (counts.get(r) ?? 0) + 1);
  const modelRows: RailRow[] = MODEL_CATEGORIES.map((c, i) => ({
    role: MODEL_KEY + c.role,
    label: c.label,
    count: counts.get(MODEL_KEY + c.role) ?? 0,
    ...(i === 0 ? { group: "model" as const } : {}),
  }));
  for (const c of MODEL_CATEGORIES) counts.delete(MODEL_KEY + c.role);
  const anyModel = modelRows.some((r) => r.count > 0);
  const known = CATEGORIES[adapter] ?? PLUMBING;
  const rows: RailRow[] = known.map((c) => ({ role: c.role, label: c.label, count: counts.get(c.role) ?? 0 }));
  const listed = new Set(known.map((c) => c.role));
  const extra = [...counts.keys()].filter((r): r is string => r !== null && !listed.has(r)).sort();
  for (const r of extra) rows.push({ role: r, label: r, count: counts.get(r) ?? 0 });
  // The model group appears only once something was labelled by the model.
  if (anyModel) rows.push(...modelRows);
  rows.push({ role: null, label: UNCLASSIFIED, count: counts.get(null) ?? 0 });
  return rows;
}

export function roleLabel(adapter: string, role: string | null, source?: "convention" | "model"): string {
  if (role === null) return UNCLASSIFIED;
  if (source === "model") return `${MODEL_CATEGORIES.find((c) => c.role === role)?.one ?? role} (labelled by the model)`;
  return (CATEGORIES[adapter] ?? PLUMBING).find((c) => c.role === role)?.one ?? role;
}
