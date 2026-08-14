import fs from "fs";
import path from "path";
import sharp from "sharp";
import { log } from "./log";
import type { SiteImage } from "./avatar";

// Uploads are accepted at up to 15 MB, but nothing that large should ever
// reach a browser. On upload we render a fixed ladder of widths in WebP and
// AVIF next to the original; the routes serve those, and the original is kept
// only as the source for regenerating them.

export const DERIVATIVE_WIDTHS = [128, 256, 512] as const;
export const DERIVATIVE_FORMATS = ["avif", "webp"] as const;

export type DerivativeFormat = (typeof DERIVATIVE_FORMATS)[number];

const MIME: Record<DerivativeFormat, string> = {
  avif: "image/avif",
  webp: "image/webp",
};

export function derivativeMime(format: string): string | null {
  return MIME[format as DerivativeFormat] ?? null;
}

function imageDir(): string {
  return path.dirname(
    path.resolve(
      /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
        "./data/settings.json"
    )
  );
}

export function derivativePath(
  kind: SiteImage,
  width: number,
  format: DerivativeFormat
): string {
  return path.join(imageDir(), `${kind}-${width}.${format}`);
}

// Widths above the source's own width are skipped rather than upscaled: a
// 200px source has no 512px detail to offer, and pretending otherwise just
// ships more bytes.
export async function generateDerivatives(
  kind: SiteImage,
  source: Buffer
): Promise<number> {
  let written = 0;
  let sourceWidth = Infinity;
  try {
    const meta = await sharp(source).metadata();
    if (meta.width) sourceWidth = meta.width;
  } catch (e) {
    log.warn(`could not read image metadata: ${(e as Error).message}`);
  }

  for (const width of DERIVATIVE_WIDTHS) {
    if (width > sourceWidth && width !== DERIVATIVE_WIDTHS[0]) continue;
    for (const format of DERIVATIVE_FORMATS) {
      const target = derivativePath(kind, width, format);
      try {
        const pipeline = sharp(source)
          .rotate() // honour EXIF orientation before resizing
          .resize({ width, withoutEnlargement: true });
        const out =
          format === "avif"
            ? await pipeline.avif({ quality: 55 }).toBuffer()
            : await pipeline.webp({ quality: 78 }).toBuffer();
        const tmp = `${target}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, out);
        fs.renameSync(tmp, target);
        written++;
      } catch (e) {
        log.warn(
          `could not write ${kind}-${width}.${format}: ${(e as Error).message}`
        );
      }
    }
  }
  log.info(`generated ${written} derivatives for ${kind}`);
  return written;
}

export function removeDerivatives(kind: SiteImage): void {
  for (const width of DERIVATIVE_WIDTHS) {
    for (const format of DERIVATIVE_FORMATS) {
      try {
        fs.unlinkSync(derivativePath(kind, width, format));
      } catch {
        // absent — nothing to remove
      }
    }
  }
}

export interface DerivativeInfo {
  width: number;
  format: DerivativeFormat;
  mtimeMs: number;
}

export function findDerivatives(kind: SiteImage): DerivativeInfo[] {
  const found: DerivativeInfo[] = [];
  for (const width of DERIVATIVE_WIDTHS) {
    for (const format of DERIVATIVE_FORMATS) {
      try {
        const st = fs.statSync(derivativePath(kind, width, format));
        if (st.isFile()) found.push({ width, format, mtimeMs: st.mtimeMs });
      } catch {
        // not generated at this size
      }
    }
  }
  return found;
}

// Builds the srcset for one format, newest-mtime version stamp included so a
// replaced image busts any cache.
export function srcSetFor(
  kind: SiteImage,
  format: DerivativeFormat,
  available: DerivativeInfo[]
): string {
  return available
    .filter((d) => d.format === format)
    .sort((a, b) => a.width - b.width)
    .map(
      (d) =>
        `/api/${kind}?w=${d.width}&f=${format}&v=${Math.round(d.mtimeMs)} ${d.width}w`
    )
    .join(", ");
}
