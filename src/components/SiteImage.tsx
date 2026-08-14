import {
  findDerivatives,
  srcSetFor,
  DERIVATIVE_FORMATS,
} from "@/lib/imageDerivatives";
import type { SiteImage as SiteImageKind } from "@/lib/avatar";

// Serves the generated derivatives, never the stored original. AVIF is
// offered first and WebP second; a browser that supports neither falls back to
// the <img> src, which points at the smallest WebP rather than the multi-
// megabyte upload.

export default function SiteImage({
  kind,
  alt,
  width,
  height,
  className,
  sizes,
}: {
  kind: SiteImageKind;
  alt: string;
  width: number;
  height: number;
  className?: string;
  sizes: string;
}) {
  const available = findDerivatives(kind);
  if (available.length === 0) return null;

  const smallest = [...available].sort((a, b) => a.width - b.width)[0];
  const fallback = `/api/${kind}?w=${smallest.width}&f=${smallest.format}&v=${Math.round(
    smallest.mtimeMs
  )}`;

  return (
    <picture>
      {DERIVATIVE_FORMATS.map((format) => {
        const srcSet = srcSetFor(kind, format, available);
        if (!srcSet) return null;
        return (
          <source
            key={format}
            type={`image/${format}`}
            srcSet={srcSet}
            sizes={sizes}
          />
        );
      })}
      <img
        className={className}
        src={fallback}
        alt={alt}
        width={width}
        height={height}
        decoding="async"
      />
    </picture>
  );
}
