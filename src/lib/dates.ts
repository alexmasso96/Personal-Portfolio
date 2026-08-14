// True when `iso` falls within the last `days` days. The NEW release badge is
// derived from this at render time rather than stored as a flag: nothing to
// persist, nothing to drift, and it survives restarts. `days <= 0` disables it,
// and a blank timestamp (a bare tag has no date) is never new.
export function isWithinDays(iso: string, days: number): boolean {
  if (!iso || days <= 0) return false;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return false;
  return Date.now() - t < days * 24 * 60 * 60 * 1000;
}

// "3 days ago" style, for the last-activity line on project cards. Rendered on
// the server, so it is a fixed string in the HTML rather than something that
// ticks — precise enough for "when did this last move".
export function formatRelative(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "last month" : `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "last year" : `${years} years ago`;
}

export function formatPostDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
