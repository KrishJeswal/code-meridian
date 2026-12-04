import type { FrameworkAdapter } from "../adapter";
import { expressAdapter } from "./express";
import { nestjsAdapter } from "./nestjs";
import { nextjsAdapter } from "./nextjs";
import { reactAdapter } from "./react";

// Detection order; the first match wins. Next.js comes before React because
// every Next.js app declares react too. Backend frameworks come before React,
// so a repo with an Express server and a React client is read as Express.
export const ADAPTERS: readonly FrameworkAdapter[] = [nextjsAdapter, nestjsAdapter, expressAdapter, reactAdapter];
