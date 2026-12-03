import type { NextConfig } from "next";

// cacheComponents/partialPrefetching are off: Clerk's provider reads request headers in the root
// layout, and all data is live from Convex on the client, so there is no static shell to gain.
const nextConfig: NextConfig = {};

export default nextConfig;
