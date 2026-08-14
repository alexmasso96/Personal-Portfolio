import pkg from "../../package.json";

// The running version, read from package.json at build time. This is what the
// admin's version pill shows and what an upstream release tag is compared
// against, so a deploy that forgets to bump package.json reports the old
// number rather than guessing from git.
export const APP_VERSION: string = pkg.version;
