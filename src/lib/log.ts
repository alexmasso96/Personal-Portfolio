// Levelled logging. Everything goes to stdout/stderr so `docker logs` stays the
// single place to look; LOG_LEVEL (debug | info | warn | error) decides how much
// of it is written. Defaults to info, so debug lines cost nothing in production
// but can be turned on without a code change.

export type LogLevel = "debug" | "info" | "warn" | "error";

const ORDER: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function threshold(): number {
  const raw = (process.env.LOG_LEVEL || "info").trim().toLowerCase();
  return raw in ORDER ? ORDER[raw as LogLevel] : ORDER.info;
}

function emit(level: LogLevel, args: unknown[]): void {
  if (ORDER[level] < threshold()) return;
  const line = `[${level}]`;
  if (level === "error") console.error(line, ...args);
  else if (level === "warn") console.warn(line, ...args);
  else console.log(line, ...args);
}

export const log = {
  debug: (...args: unknown[]) => emit("debug", args),
  info: (...args: unknown[]) => emit("info", args),
  warn: (...args: unknown[]) => emit("warn", args),
  error: (...args: unknown[]) => emit("error", args),
};
