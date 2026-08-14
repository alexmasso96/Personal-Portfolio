import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { defaultPrivacyMarkdown } from "@/lib/privacy";
import Markdown from "@/components/Markdown";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { og } = getSettings();
  return {
    title: "Privacy",
    description: "What this site stores, why, and for how long.",
    ...(og.siteUrl ? { alternates: { canonical: "/privacy" } } : {}),
  };
}

export default function PrivacyPage() {
  const settings = getSettings();
  // Whatever was written in the admin, or the shipped default when nothing
  // has been. Both are Markdown, so there is one rendering path.
  const body =
    settings.privacyPolicy.trim() || defaultPrivacyMarkdown(settings);

  return (
    <main>
      <section>
        <h1>Privacy</h1>
        <p className="section-sub">
          What this site stores, why, and how to have it removed.
        </p>
        <Markdown>{body}</Markdown>
      </section>
    </main>
  );
}
