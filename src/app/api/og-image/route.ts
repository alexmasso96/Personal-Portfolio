import { imageGet } from "@/lib/imageRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return imageGet("og-image", request);
}
