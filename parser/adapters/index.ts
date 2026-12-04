import type { FrameworkAdapter } from "../adapter";
import { nestjsAdapter } from "./nestjs";
import { nextjsAdapter } from "./nextjs";
import { reactAdapter } from "./react";

// Detection order; the first match wins. Next.js comes before React because
// every Next.js app declares react too.
export const ADAPTERS: readonly FrameworkAdapter[] = [nextjsAdapter, nestjsAdapter, reactAdapter];
