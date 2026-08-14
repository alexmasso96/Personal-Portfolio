// Colours for the language dot on project cards, matching the shades GitHub
// uses so the cue reads the way people already expect. Only the languages a
// portfolio is likely to show — anything unlisted falls back to a neutral dot
// rather than guessing.

const COLORS: Record<string, string> = {
  c: "#555555",
  "c++": "#f34b7d",
  "c#": "#178600",
  css: "#563d7c",
  dart: "#00b4ab",
  dockerfile: "#384d54",
  elixir: "#6e4a7e",
  go: "#00add8",
  haskell: "#5e5086",
  html: "#e34c26",
  java: "#b07219",
  javascript: "#f1e05a",
  jupyter: "#da5b0b",
  "jupyter notebook": "#da5b0b",
  kotlin: "#a97bff",
  lua: "#000080",
  makefile: "#427819",
  markdown: "#083fa1",
  nix: "#7e7eff",
  "objective-c": "#438eff",
  perl: "#0298c3",
  php: "#4f5d95",
  python: "#3572a5",
  r: "#198ce7",
  ruby: "#701516",
  rust: "#dea584",
  scala: "#c22d40",
  shell: "#89e051",
  svelte: "#ff3e00",
  swift: "#f05138",
  typescript: "#3178c6",
  vim: "#199f4b",
  "vim script": "#199f4b",
  vue: "#41b883",
  zig: "#ec915c",
};

const FALLBACK = "#8b949e";

export function languageColor(language: string | null | undefined): string {
  if (!language) return FALLBACK;
  return COLORS[language.trim().toLowerCase()] ?? FALLBACK;
}
