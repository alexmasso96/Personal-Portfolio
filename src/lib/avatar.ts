import fs from "fs";
import path from "path";

// Site images (the profile picture and the Open Graph thumbnail) live next
// to settings.json in the data volume shared by the public and admin
// containers: the admin container writes them, both containers serve them.
// public/ is baked into the image at build time, so uploads must live here.

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

// One entry per uploadable site image; the value is the stored basename.
export type SiteImage = "avatar" | "og-image";

export const AVATAR_MAX_MB = 15;
export const AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024;

function imageDir(): string {
  return path.dirname(
    path.resolve(
      /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
        "./data/settings.json"
    )
  );
}

export interface AvatarInfo {
  path: string;
  mime: string;
  mtimeMs: number;
}

export function findSiteImage(kind: SiteImage): AvatarInfo | null {
  for (const [ext, mime] of Object.entries(MIME_BY_EXT)) {
    const file = path.join(imageDir(), `${kind}${ext}`);
    try {
      const st = fs.statSync(file);
      if (st.isFile()) return { path: file, mime, mtimeMs: st.mtimeMs };
    } catch {
      // not this extension — keep looking
    }
  }
  return null;
}

// Identify the image type from magic bytes rather than trusting the
// client-supplied content type.
export function sniffImageMime(bytes: Buffer): string | null {
  if (
    bytes.length > 8 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length > 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (
    bytes.length > 6 &&
    ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))
  ) {
    return "image/gif";
  }
  return null;
}

export function saveSiteImage(
  kind: SiteImage,
  bytes: Buffer,
  mime: string
): void {
  const ext = Object.keys(MIME_BY_EXT).find((e) => MIME_BY_EXT[e] === mime);
  if (!ext) throw new Error(`Unsupported image type: ${mime}`);
  const dir = imageDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${kind}${ext}`);
  const tmp = `${file}.${process.pid}.tmp`;
  // Write the replacement fully before touching the current image, so a
  // failed write can never lose the existing one.
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, file);
  removeSiteImage(kind, ext);
}

export function removeSiteImage(kind: SiteImage, keepExt?: string): void {
  for (const ext of Object.keys(MIME_BY_EXT)) {
    if (ext === keepExt) continue;
    try {
      fs.unlinkSync(path.join(imageDir(), `${kind}${ext}`));
    } catch {
      // absent — nothing to remove
    }
  }
}

// Existing avatar call sites use these named wrappers.
export const findAvatar = () => findSiteImage("avatar");
export const findOgImage = () => findSiteImage("og-image");
