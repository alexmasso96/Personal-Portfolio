import { notFound } from "next/navigation";
import { getSettings, adminEnabled, redactSettings } from "@/lib/settings";
import { getAvailableProjects, type AvailableProject } from "@/lib/gitdata";
import { getPosts } from "@/lib/blog";
import { getMessages } from "@/lib/messages";
import { findAvatar, findOgImage } from "@/lib/avatar";
import { isAuthenticated } from "@/lib/auth";
import AdminClient from "./AdminClient";
import AdminLogin from "./AdminLogin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdminPage() {
  if (!adminEnabled()) notFound();
  // Checked here as well as in proxy.ts: nothing below this line should run
  // for a caller without a session, including the settings read.
  if (!(await isAuthenticated())) return <AdminLogin />;

  const settings = getSettings();
  let projects: AvailableProject[] = [];
  try {
    projects = await getAvailableProjects();
  } catch {
    projects = [];
  }

  const avatar = findAvatar();
  const ogImage = findOgImage();
  return (
    <AdminClient
      initial={redactSettings(settings)}
      initialProjects={projects}
      initialPosts={getPosts()}
      initialMessages={getMessages()}
      initialAvatarVersion={avatar ? Math.round(avatar.mtimeMs) : null}
      initialOgVersion={ogImage ? Math.round(ogImage.mtimeMs) : null}
    />
  );
}
