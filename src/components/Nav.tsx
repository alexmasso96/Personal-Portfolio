import Link from "next/link";
import type { Settings } from "@/lib/settings";

interface Props {
  settings: Settings;
  // Links only render for sections that actually exist on the page
  hasAbout: boolean;
  hasBlog: boolean;
}

export default function Nav({ settings, hasAbout, hasBlog }: Props) {
  const nav = settings.nav;
  if (!nav.enabled) return null;

  const items: { href: string; label: string }[] = [];
  if (nav.about && hasAbout) items.push({ href: "/#about", label: "About" });
  if (nav.projects) items.push({ href: "/#projects", label: "Projects" });
  if (nav.activity) {
    items.push({ href: "/#activity", label: "Activity history" });
  }
  if (nav.blog && hasBlog) items.push({ href: "/#blog", label: "Blog" });
  if (nav.contact) items.push({ href: "/#contact", label: "Contact" });

  return (
    <nav className="site-nav">
      <div className="site-nav-inner">
        <Link href="/" className="site-nav-brand">
          {settings.profile.name}
        </Link>
        {items.length > 0 && (
          <div className="site-nav-links">
            {items.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </nav>
  );
}
