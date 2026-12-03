import { clerkMiddleware } from "@clerk/nextjs/server";

// UX only: sends signed-out visitors on /app to sign in. Every permission check lives in Convex,
// so a path that slips past this still gets no data.
export default clerkMiddleware(async (auth, req) => {
  if (req.nextUrl.pathname.startsWith("/app")) await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
