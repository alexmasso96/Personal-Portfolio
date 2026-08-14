// Runs once per server process, before the first request is served. Keep it
// non-blocking: register() must return promptly or startup stalls.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Resolve admin credentials at startup, not on the first login attempt:
  // when a password has to be generated, the operator needs to see it in the
  // boot logs rather than discover it by failing to sign in.
  if (process.env.ADMIN_ENABLED === "true") {
    const { getAuthState } = await import("./lib/auth");
    getAuthState();

    // Only the admin container checks for a new version of the app: it is the
    // only one that displays the answer, and the public site has no business
    // announcing this deployment to an upstream forge on a timer.
    const { startUpdatePolling } = await import("./lib/updates");
    startUpdatePolling();
  }

  const { startReleasePolling } = await import("./lib/releases");
  startReleasePolling();

  const { startRetentionSchedule } = await import("./lib/retention");
  startRetentionSchedule();
}
