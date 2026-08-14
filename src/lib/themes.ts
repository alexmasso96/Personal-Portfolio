// Client-safe theme and feed-limit constants (no Node imports — this module
// is bundled into the admin client).

export const THEMES = ["dark", "nordic", "auto"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  dark: "GitHub dark",
  nordic: "Nordic",
  auto: "Follow system",
};

// Small color swatches shown in the admin theme picker: [bg, accent, highlight]
export const THEME_SWATCHES: Record<Theme, [string, string, string]> = {
  dark: ["#0d1117", "#58a6ff", "#39d353"],
  nordic: ["#faf6f0", "#1e3a2f", "#8f4a33"],
  // Half of each, since which one a visitor sees depends on their device.
  auto: ["#0d1117", "#faf6f0", "#58a6ff"],
};

export const DEFAULT_FEED_LIMIT = 25;
export const MAX_FEED_LIMIT = 100;

export function sanitizeTheme(v: unknown): Theme | null {
  return THEMES.includes(v as Theme) ? (v as Theme) : null;
}

export function sanitizeFeedLimit(v: unknown): number | null {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.max(n, 1), MAX_FEED_LIMIT);
}
