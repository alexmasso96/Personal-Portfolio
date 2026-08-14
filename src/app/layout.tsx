import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter, Playfair_Display } from "next/font/google";
import { getSettings } from "@/lib/settings";
import { getPublishedPosts } from "@/lib/blog";
import { findOgImage } from "@/lib/avatar";
import Nav from "@/components/Nav";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export async function generateMetadata(): Promise<Metadata> {
  const s = getSettings();
  const description = `Portfolio of ${s.profile.name}: ${s.profile.headline}.`;
  const ogTitle = s.og.title || s.siteTitle;
  // Link previews only carry what was explicitly written in the admin's
  // Open Graph section — never profile details like name or headline. The
  // neutral default must be set explicitly: with the key absent, Next
  // inherits the profile-based page description into og:description.
  const ogDescription =
    s.og.description || "Projects, contribution activity, and contact.";
  const image = findOgImage();
  const imageUrl = image
    ? `/api/og-image?v=${Math.round(image.mtimeMs)}`
    : undefined;

  // Absolute URLs (required by most link scrapers) need the public origin.
  let metadataBase: URL | undefined;
  try {
    metadataBase = s.og.siteUrl ? new URL(s.og.siteUrl) : undefined;
  } catch {
    metadataBase = undefined;
  }

  // Without metadataBase, Next resolves relative og:image/og:url against a
  // localhost fallback — worse than omitting them, so gate both on it.
  const withImage = metadataBase && imageUrl;
  return {
    ...(metadataBase ? { metadataBase } : {}),
    title: s.siteTitle,
    description,
    openGraph: {
      type: "website",
      siteName: s.siteTitle,
      title: ogTitle,
      description: ogDescription,
      ...(metadataBase ? { url: "/" } : {}),
      ...(withImage
        ? { images: [{ url: imageUrl, width: 1200, height: 630 }] }
        : {}),
    },
    // Lets a reader discover the feed from the page itself.
    ...(metadataBase
      ? {
          alternates: {
            types: { "application/rss+xml": [{ url: "/feed.xml", title: s.siteTitle }] },
          },
        }
      : {}),
    twitter: {
      card: withImage && s.og.style === "large" ? "summary_large_image" : "summary",
      title: ogTitle,
      description: ogDescription,
      ...(withImage ? { images: [imageUrl] } : {}),
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const settings = getSettings();
  const hasAbout =
    settings.profile.experience.length > 0 ||
    settings.profile.education.length > 0 ||
    settings.profile.skills.length > 0;
  const hasBlog = getPublishedPosts().length > 0;
  return (
    <html
      lang="en"
      data-theme={settings.theme}
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${playfair.variable}`}
    >
      <body>
        <Nav settings={settings} hasAbout={hasAbout} hasBlog={hasBlog} />
        {children}
      </body>
    </html>
  );
}
