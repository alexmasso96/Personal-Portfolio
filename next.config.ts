import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // The libraries here resolve their storage paths at runtime
  // (path.resolve(process.env.SETTINGS_FILE || "./data/settings.json") and
  // friends), which the file tracer cannot follow statically — so it errs
  // towards copying the whole project, and data/ lands inside
  // .next/standalone. That directory holds the admin password hash, the SMTP
  // and API credentials and visitors' messages, and .next/standalone is what
  // the Dockerfile copies into the published image.
  //
  // .dockerignore already keeps data/ out of the build context, so this is the
  // second of two locks rather than the only one: it also covers a plain
  // `npm run build` on a machine where the app has been run.
  outputFileTracingExcludes: {
    "*": [
      "data/**",
      ".git/**",
      "docs/**",
      "guides/**",
      "scripts/**",
      ".next/cache/**",
    ],
  },
};

export default nextConfig;
