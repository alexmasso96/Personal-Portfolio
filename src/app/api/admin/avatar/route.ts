import { imageUpload, imageDelete } from "@/lib/imageRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return imageUpload(request, "avatar");
}

export async function DELETE() {
  return imageDelete("avatar");
}
