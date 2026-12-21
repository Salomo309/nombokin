import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { errorResponse } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rateLimit";
import { saveUploadedImage } from "@/server/services/uploadService";

// POST /api/upload/qris — unggah gambar QRIS sendiri (semua tier boleh)
export async function POST(request: NextRequest) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const limited = await checkRateLimit(request, {
    key: "upload", limit: 10, windowSeconds: 300, identifier: auth.tenantId,
  });
  if (limited) return limited;

  try {
    const formData = await request.formData();
    const { url } = await saveUploadedImage(formData.get("file") as File | null, "qris");
    return NextResponse.json({ success: true, url });
  } catch (err) {
    return errorResponse(err, "[UploadQris/POST]", "Failed to upload QRIS image");
  }
}
