import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";

// Served by the app rather than left to whatever the CDN answers by default,
// so the policy lives with the site and ships with the project.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const { og } = getSettings();
  const base = og.siteUrl.replace(/\/+$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // The admin is 404 on the public container anyway; listing it here
        // would only advertise a path worth probing. These are the routes
        // that exist publicly but have nothing to index.
        disallow: ["/api/", "/healthz"],
      },
    ],
    ...(base ? { sitemap: `${base}/sitemap.xml`, host: base } : {}),
  };
}
