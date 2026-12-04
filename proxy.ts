import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublic = createRouteMatcher([
  // The landing page for signed-out visitors; signed in, the same address is
  // the dashboard. The page itself decides which (app/page.tsx).
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  // Called by Clerk, not a browser; authenticated by its Svix signature.
  "/api/webhooks/clerk",
  // Called by the agent's tools, not a browser; authenticated by the
  // analysis-scoped token the database verifies.
  "/api/agent-tools/(.*)",
]);

// Protection happens here rather than in pages so a signed-out request is
// redirected before any rendering starts and no page HTML is sent.
export default clerkMiddleware(async (auth, req) => {
  if (!isPublic(req)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
