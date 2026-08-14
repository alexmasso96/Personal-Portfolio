import fs from "fs";
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_MB,
  findSiteImage,
  removeSiteImage,
  saveSiteImage,
  sniffImageMime,
  type SiteImage,
} from "@/lib/avatar";
import { requireAdmin } from "@/lib/auth";
import {
  derivativeMime,
  derivativePath,
  generateDerivatives,
  removeDerivatives,
  type DerivativeFormat,
} from "@/lib/imageDerivatives";

// Shared handlers behind /api/<image> (public GET) and /api/admin/<image>
// (upload/remove, admin container only).

// A ?w=&f= pair asks for one of the generated derivatives; without it the
// caller gets the stored original. Pages only ever reference derivatives, so
// the original is effectively the archive copy.
export function imageGet(kind: SiteImage, request?: Request): Response {
  if (request) {
    const params = new URL(request.url).searchParams;
    const width = Number(params.get("w"));
    const format = params.get("f") || "";
    const mime = derivativeMime(format);
    if (Number.isFinite(width) && width > 0 && mime) {
      try {
        const bytes = fs.readFileSync(
          derivativePath(kind, width, format as DerivativeFormat)
        );
        return new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": mime,
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
      } catch {
        // Fall through to the original: a missing derivative should degrade
        // to a working image, not a broken one.
      }
    }
  }

  const info = findSiteImage(kind);
  if (!info) {
    return new Response("Not found", { status: 404 });
  }
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(info.path);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": info.mime,
      // Pages reference this with ?v=<mtime>, so each upload gets a fresh
      // URL and the response can be cached hard.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

export async function imageUpload(
  request: Request,
  kind: SiteImage
): Promise<Response> {
  const denied = await requireAdmin();
  if (denied) return denied;

  // formData() buffers the entire body in memory, so reject oversized
  // uploads from the Content-Length header before parsing (64 KB of slack
  // for the multipart framing).
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > AVATAR_MAX_BYTES + 64 * 1024) {
    return Response.json(
      { error: `Image is too large (max ${AVATAR_MAX_MB} MB)` },
      { status: 413 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "Expected multipart form data" },
      { status: 400 }
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Missing image file" }, { status: 400 });
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return Response.json(
      { error: `Image is too large (max ${AVATAR_MAX_MB} MB)` },
      { status: 413 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffImageMime(bytes);
  if (!mime) {
    return Response.json(
      { error: "Use a PNG, JPEG, WebP, or GIF image" },
      { status: 415 }
    );
  }

  try {
    saveSiteImage(kind, bytes, mime);
    await generateDerivatives(kind, bytes);
  } catch (e) {
    return Response.json(
      { error: `Could not save image: ${(e as Error).message}` },
      { status: 500 }
    );
  }
  return Response.json({ ok: true });
}

export async function imageDelete(kind: SiteImage): Promise<Response> {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    removeSiteImage(kind);
    removeDerivatives(kind);
  } catch (e) {
    return Response.json(
      { error: `Could not remove image: ${(e as Error).message}` },
      { status: 500 }
    );
  }
  return Response.json({ ok: true });
}
