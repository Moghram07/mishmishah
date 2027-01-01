/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  /* the build, for the diagnostic report (?diag=1): Vercel's commit, or "local" */
  env: { NEXT_PUBLIC_BUILD_ID: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7) },
  // Pin the workspace root — a stray parent lockfile would otherwise confuse tracing.
  outputFileTracingRoot: import.meta.dirname,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
  /*
    The phone panel's option pictures: every URL carries the picture's own
    hash (`lib/visualizer/optionPictures.ts`), so a phone keeps each for good
    and fetches it again only when it is redrawn under a new hash.
  */
  async headers() {
    const forGood = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    // each URL carries its file's hash (?v=): kept for good, fetched again only when remade
    /*
      The private admin (the phone-fabric plan, round 3): never kept by a
      cache or a search engine, never framed by another site, and no address
      of it handed on to another site.
    */
    const admin = [
      { key: "Cache-Control", value: "private, no-store, max-age=0" },
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ];
    return [
      { source: "/options/:path*", headers: forGood },
      { source: "/mannequin/tinted/:path*", headers: forGood },
      { source: "/admin", headers: admin },
      { source: "/admin/:path*", headers: admin },
      { source: "/api/admin/:path*", headers: admin },
    ];
  },
};

export default nextConfig;
