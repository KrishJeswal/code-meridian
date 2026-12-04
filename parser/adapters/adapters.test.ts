import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { CATEGORIES } from "../../lib/taxonomy";
import { GENERIC_ROLES } from "../adapter";
import { parseRepository } from "../index";
import { invariantViolations } from "../read";
import { EXPRESS_ROLES } from "./express";
import { ADAPTERS } from "./index";
import { NESTJS_ROLES } from "./nestjs";
import { NEXTJS_ROLES } from "./nextjs";
import { REACT_ADAPTER_ROLES } from "./react";

const dirs: string[] = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function fixtureDir(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), "meridian-adapters-"));
  dirs.push(root);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  }
  return root;
}

function parse(files: Record<string, string>) {
  const r = parseRepository(fixtureDir(files), { adapters: ADAPTERS });
  assert.deepEqual(invariantViolations(r), []);
  return r;
}

const roles = (r: ReturnType<typeof parse>) => Object.fromEntries(r.files.map((f) => [f.path, f.role]));
const routes = (r: ReturnType<typeof parse>) => r.routes.map((x) => `${x.method} ${x.path} ${x.file}`).sort();
const gaps = (r: ReturnType<typeof parse>) => r.routeGaps.map((g) => `${g.reason} ${g.file}`).sort();

const NEXT_PKG = JSON.stringify({ name: "web", dependencies: { next: "16", react: "19" } });
const NEST_PKG = JSON.stringify({ name: "api", dependencies: { "@nestjs/core": "11", "@nestjs/common": "11" } });

test("Next.js: pages are GET at their folder path; route.ts methods come from its exports", () => {
  const r = parse({
    "package.json": NEXT_PKG,
    "app/page.tsx": "export default function P() { return null; }",
    "app/(shop)/cart/[id]/page.tsx": "export default function P() { return null; }",
    "app/api/items/route.ts": "export async function GET() {}\nexport const POST = async () => {};\nexport function helper() {}",
    "app/api/auth/[...nextauth]/route.ts": "const handler = () => {};\nexport { handler as GET, handler as POST };",
    "app/api/proxy/route.ts": "export * from './impl';",
    "app/api/proxy/impl.ts": "export function GET() {}",
    "app/@modal/(.)photo/page.tsx": "export default function P() { return null; }",
    "app/_private/page.tsx": "export default function P() { return null; }",
    "app/actions.ts": "'use server';\nexport async function save() {}",
    "components/Button.tsx": "export function Button() { return null; }",
    "hooks/use-toast.ts": "export function useToast() {}",
    "pages/blog/index.tsx": "export default function P() { return null; }",
    "pages/api/legacy.ts": "export default function h() {}",
  });
  assert.equal(r.adapter, "nextjs");
  assert.deepEqual(routes(r), [
    "GET / app/page.tsx",
    "GET /api/auth/[...nextauth] app/api/auth/[...nextauth]/route.ts",
    "GET /api/items app/api/items/route.ts",
    "GET /blog pages/blog/index.tsx",
    "GET /cart/[id] app/(shop)/cart/[id]/page.tsx",
    "POST /api/auth/[...nextauth] app/api/auth/[...nextauth]/route.ts",
    "POST /api/items app/api/items/route.ts",
  ]);
  assert.deepEqual(gaps(r), [
    "export-star app/api/proxy/route.ts",
    "method-not-in-syntax pages/api/legacy.ts",
    "parallel-route-slot app/@modal/(.)photo/page.tsx",
  ]);
  const role = roles(r);
  assert.equal(role["app/actions.ts"], "server-action");
  assert.equal(role["components/Button.tsx"], "component");
  assert.equal(role["hooks/use-toast.ts"], "hook");
  assert.equal(role["app/_private/page.tsx"], null);
  assert.equal(role["pages/api/legacy.ts"], "route");
});

test("Next.js: basePath in next.config means no paths at all", () => {
  const r = parse({
    "package.json": NEXT_PKG,
    "next.config.js": "module.exports = { basePath: '/docs' };",
    "app/page.tsx": "export default function P() { return null; }",
  });
  assert.deepEqual(r.routes, []);
  assert.deepEqual(gaps(r), ["base-path-or-i18n app/page.tsx"]);
});

const CONTROLLER = `import { Controller, Get, Post, Delete as Del } from "@nestjs/common";
import { Get as OtherGet } from "elsewhere";
@Controller("users")
export class UsersController {
  @Get() list() {}
  @Get(":id") one() {}
  @Post(["", "bulk"]) create() {}
  @Del(":id") remove() {}
  @OtherGet("nope") notNest() {}
  @Get(PATH) computed() {}
}
const PATH = "x";
`;

test("NestJS: roles from suffixes; routes join the controller and method paths", () => {
  const r = parse({
    "package.json": NEST_PKG,
    "src/main.ts": "async function b() { const app = await NestFactory.create(AppModule); app.setGlobalPrefix('api'); }",
    "src/users/users.controller.ts": CONTROLLER,
    "src/users/users.service.ts": "export class UsersService {}",
    "src/users/users.module.ts": "export class UsersModule {}",
    "src/users/user.entity.ts": "export class User {}",
    "src/health.controller.ts": `import { Controller, Get } from "@nestjs/common";\n@Controller({ path: "health", host: "admin.example.com" })\nexport class H { @Get() ok() {} }`,
    "src/users/users.controller.spec.ts": "export {};",
  });
  assert.equal(r.adapter, "nestjs");
  assert.deepEqual(routes(r), [
    "DELETE /api/users/:id src/users/users.controller.ts",
    "GET /api/users src/users/users.controller.ts",
    "GET /api/users/:id src/users/users.controller.ts",
    "POST /api/users src/users/users.controller.ts",
    "POST /api/users/bulk src/users/users.controller.ts",
  ]);
  assert.deepEqual(gaps(r), ["controller-option src/health.controller.ts", "path-not-literal src/users/users.controller.ts"]);
  const role = roles(r);
  assert.equal(role["src/main.ts"], "bootstrap");
  assert.equal(role["src/users/users.controller.ts"], "controller");
  assert.equal(role["src/users/users.service.ts"], "service");
  assert.equal(role["src/users/users.module.ts"], "module");
  assert.equal(role["src/users/user.entity.ts"], "entity");
  assert.equal(role["src/users/users.controller.spec.ts"], "test");
});

test("NestJS: a global prefix that isn't a single literal shows no routes", () => {
  const r = parse({
    "package.json": NEST_PKG,
    "src/main.ts": "const p = 'v'; app.setGlobalPrefix(p);",
    "src/a.controller.ts": `import { Controller, Get } from "@nestjs/common";\n@Controller("a")\nexport class A { @Get() x() {} }`,
  });
  assert.deepEqual(r.routes, []);
  assert.deepEqual(gaps(r), ["global-prefix-not-literal src/a.controller.ts"]);
});

test("React: entries are what index.html loads; components and hooks by name", () => {
  const r = parse({
    "package.json": JSON.stringify({ name: "spa", dependencies: { react: "19" } }),
    "index.html": `<html><body><script type="module" src="/src/main.tsx"></script></body></html>`,
    "src/main.tsx": "import './App';",
    "src/App.tsx": "export default function App() { return null; }",
    "src/useCounter.ts": "export function useCounter() {}",
    "src/utils.ts": "export const u = 1;",
    "vite.config.ts": "export default {};",
  });
  assert.equal(r.adapter, "react");
  assert.deepEqual(roles(r), {
    "src/App.tsx": "component",
    "src/main.tsx": "entry",
    "src/useCounter.ts": "hook",
    "src/utils.ts": null,
    "vite.config.ts": "config",
  });
  assert.deepEqual(r.routes, []);
});

test("no adapter: it still parses, with generic roles and no routes", () => {
  const r = parse({
    "package.json": JSON.stringify({ name: "lib" }),
    "src/index.ts": "export const a = 1;",
    "src/index.test.ts": "import { a } from './index';",
    "eslint.config.js": "export default [];",
  });
  assert.equal(r.adapter, "none");
  assert.deepEqual(roles(r), { "eslint.config.js": "config", "src/index.test.ts": "test", "src/index.ts": null });
  assert.deepEqual(r.routes, []);
  assert.deepEqual(r.routeGaps, []);
});

test("every role an adapter can give has a rail category, and none is left over", () => {
  const byAdapter: Record<string, readonly string[]> = {
    nextjs: NEXTJS_ROLES,
    nestjs: NESTJS_ROLES,
    react: REACT_ADAPTER_ROLES,
    express: EXPRESS_ROLES,
    none: [],
  };
  for (const [id, own] of Object.entries(byAdapter)) {
    const listed = CATEGORIES[id].map((c) => c.role).sort();
    assert.deepEqual(listed, [...new Set([...own, ...GENERIC_ROLES])].sort(), id);
  }
});

test("the parser core names no framework", () => {
  const core = path.join(__dirname, "..");
  for (const f of readdirSync(core).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
    const text = readFileSync(path.join(core, f), "utf8").toLowerCase();
    for (const word of ["nextjs", "next.js", "nestjs", "react"]) assert.ok(!text.includes(word), `${f} mentions ${word}`);
  }
});

test("the Next.js adapter labels what the framework and tools load by convention, and nothing else", () => {
  const root = fixtureDir({
    "package.json": JSON.stringify({ name: "web", dependencies: { next: "16", react: "19" } }),
    "app/layout.tsx": "export default function L() { return null; }",
    "app/(shop)/cart/page.tsx": "export default function P() { return null; }",
    "app/api/items/route.ts": "export function GET() {}",
    "app/_parts/page.tsx": "export default function P() { return null; }",
    "app/cart-view.tsx": "export const x = 1;",
    "middleware.ts": "export function middleware() {}",
    "next.config.ts": "export default {};",
    "lib/util.ts": "export const u = 1;",
    "lib/util.test.ts": "import { u } from './util';",
  });
  const r = parseRepository(root, { adapters: ADAPTERS });
  assert.equal(r.adapter, "nextjs");
  assert.deepEqual(
    Object.fromEntries(r.files.map((f) => [f.path, [f.role, f.reachedByFramework]])),
    {
      "app/(shop)/cart/page.tsx": ["page", true],
      "app/_parts/page.tsx": [null, false],
      "app/api/items/route.ts": ["route", true],
      "app/cart-view.tsx": [null, false],
      "app/layout.tsx": ["layout", true],
      "lib/util.test.ts": ["test", true],
      "lib/util.ts": [null, false],
      "middleware.ts": ["middleware", true],
      "next.config.ts": ["config", true],
    },
  );
  assert.deepEqual(invariantViolations(r), []);
});

test("Express: roles from folders in either spelling; the start script's file is the entry; no routes", () => {
  const r = parse({
    "package.json": JSON.stringify({ name: "api", main: "src/index.js", scripts: { start: "node src/index.js" }, dependencies: { express: "4" } }),
    "src/index.js": "const app = require('./app');",
    "src/app.js": "const routes = require('./routes/v1');",
    "src/routes/v1/index.js": "const c = require('../../controllers/user.controller');",
    "src/route/legacy.js": "module.exports = {};",
    "src/controllers/user.controller.js": "module.exports = {};",
    "src/middlewares/auth.js": "module.exports = {};",
    "src/validations/user.validation.js": "module.exports = {};",
    "src/models/user.model.js": "module.exports = {};",
    "src/services/user.service.js": "module.exports = {};",
    "src/config/config.js": "module.exports = {};",
    "src/utils/catchAsync.js": "module.exports = {};",
    "tests/user.test.js": "require('../src/app');",
  });
  assert.equal(r.adapter, "express");
  assert.deepEqual(roles(r), {
    "src/app.js": null,
    "src/config/config.js": "config",
    "src/controllers/user.controller.js": "controller",
    "src/index.js": "entry",
    "src/middlewares/auth.js": "middleware",
    "src/models/user.model.js": "model",
    "src/route/legacy.js": "router",
    "src/routes/v1/index.js": "router",
    "src/services/user.service.js": "service",
    "src/utils/catchAsync.js": null,
    "src/validations/user.validation.js": "validator",
    "tests/user.test.js": "test",
  });
  assert.deepEqual(r.routes, []);
  assert.deepEqual(r.routeGaps, []);
  assert.ok(r.edges.length >= 4);
});

test("Express only in devDependencies (a test server) is not an Express app", () => {
  const r = parse({
    "package.json": JSON.stringify({ name: "client", devDependencies: { express: "4" } }),
    "source/index.ts": "export const get = 1;",
    "test/routes/server.ts": "export {};",
  });
  assert.equal(r.adapter, "none");
});
