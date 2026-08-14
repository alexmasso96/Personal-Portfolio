#!/usr/bin/env bash
#
# Publish a GitHub release for the version in package.json, using that
# version's section of RELEASE_NOTES.md as the body.
#
#   npm run release              # publish v<version> from package.json
#   npm run release -- --dry-run # print exactly what would be published
#   npm run release -- --commits # append the commit list since the last tag
#
# package.json is the single source of truth for the version — it is what the
# admin's version pill reports as "running" — so the tag is always
# v<package.json version> and there is no version argument to get wrong.
#
# Uses the GitHub CLI when it is installed, otherwise the REST API with
# GITHUB_TOKEN. Nothing is installed by this script and it adds no dependency
# to the project.

set -euo pipefail

cd "$(dirname "$0")/.."

DRY_RUN=0
WITH_COMMITS=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --commits) WITH_COMMITS=1 ;;
    *) echo "release: unknown option '$arg'" >&2; exit 2 ;;
  esac
done

die() { echo "release: $*" >&2; exit 1; }

VERSION=$(node -p "require('./package.json').version")
TAG="v${VERSION}"

# --- the notes ------------------------------------------------------------
# Everything between "## <version>" and the next "## " heading. A "### "
# subheading does not match, so the section keeps its own structure.
NOTES=$(awk -v want="## ${VERSION}" '
  $0 == want { found = 1; next }
  found && /^## / { exit }
  found { print }
' RELEASE_NOTES.md)

# Trim leading and trailing blank lines.
NOTES=$(printf '%s\n' "$NOTES" | sed -e '/./,$!d' | sed -e :a -e '/^\n*$/{$d;N;};/\n$/ba')

[ -n "$NOTES" ] || die "RELEASE_NOTES.md has no '## ${VERSION}' section.
Add one before releasing — a release with no notes is what the update pill
shows to everyone who runs this project."

if [ "$WITH_COMMITS" -eq 1 ]; then
  PREV=$(git describe --tags --abbrev=0 2>/dev/null || true)
  if [ -n "$PREV" ]; then
    LOG=$(git log --no-merges --pretty='- %s' "${PREV}..HEAD")
    RANGE="since ${PREV}"
  else
    LOG=$(git log --no-merges --pretty='- %s')
    RANGE="full history"
  fi
  [ -n "$LOG" ] && NOTES="${NOTES}

<details><summary>Commits (${RANGE})</summary>

${LOG}

</details>"
fi

# --- preflight ------------------------------------------------------------
if [ "$DRY_RUN" -eq 0 ]; then
  [ -z "$(git status --porcelain)" ] || die "working tree is dirty — commit or stash first."
  git rev-parse -q --verify "refs/tags/${TAG}" >/dev/null &&
    die "tag ${TAG} already exists locally. Bump the version in package.json first."
  git ls-remote --exit-code --tags origin "refs/tags/${TAG}" >/dev/null 2>&1 &&
    die "tag ${TAG} already exists on origin. Bump the version in package.json first."
fi

BRANCH=$(git rev-parse --abbrev-ref HEAD)
COMMIT=$(git rev-parse HEAD)

echo "release: ${TAG} from ${BRANCH} @ ${COMMIT:0:8}"
echo "───────────────────────────────────────────"
printf '%s\n' "$NOTES"
echo "───────────────────────────────────────────"

if [ "$DRY_RUN" -eq 1 ]; then
  echo "release: dry run, nothing published."
  exit 0
fi

# --- publish --------------------------------------------------------------
# The tag is created by the release itself, at the current commit, so a tag
# never exists without the notes that explain it.
if command -v gh >/dev/null 2>&1; then
  printf '%s\n' "$NOTES" |
    gh release create "$TAG" --title "$VERSION" --target "$COMMIT" --notes-file -
else
  [ -n "${GITHUB_TOKEN:-}" ] ||
    die "neither the gh CLI nor GITHUB_TOKEN is available.
Install the GitHub CLI, or export a token with 'contents: write' access."

  REMOTE=$(git remote get-url origin)
  # Accepts git@github.com:owner/name.git and https://github.com/owner/name
  REPO=$(printf '%s' "$REMOTE" | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
  case "$REPO" in
    */*) : ;;
    *) die "origin does not look like a GitHub repository: ${REMOTE}" ;;
  esac

  BODY=$(node -e '
    let s = "";
    process.stdin.on("data", d => (s += d)).on("end", () => {
      process.stdout.write(JSON.stringify({
        tag_name: process.argv[1],
        name: process.argv[2],
        target_commitish: process.argv[3],
        body: s,
      }));
    });
  ' "$TAG" "$VERSION" "$COMMIT" <<<"$NOTES")

  HTTP=$(curl -sS -o /tmp/release-out.json -w '%{http_code}' \
    -X POST "https://api.github.com/repos/${REPO}/releases" \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" \
    -H "Accept: application/vnd.github+json" \
    -H "Content-Type: application/json" \
    -d "$BODY")

  if [ "$HTTP" != "201" ]; then
    echo "release: GitHub answered ${HTTP}" >&2
    cat /tmp/release-out.json >&2
    rm -f /tmp/release-out.json
    exit 1
  fi
  node -p "'published: ' + require('/tmp/release-out.json').html_url"
  rm -f /tmp/release-out.json
fi

echo "release: ${TAG} published. The update pill picks it up on its next check."
