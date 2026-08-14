import { imageUpload, imageDelete } from "@/lib/imageRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return imageUpload(request, "og-image");
}

export async function DELETE() {
  return imageDelete("og-image");
}
