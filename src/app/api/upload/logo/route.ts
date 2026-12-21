import { NextRequest, NextResponse } from "next/server";
import { requireTier } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rateLimit";
import { saveUploadedImage } from "@/server/services/uploadService";

export async function POST(request: NextRequest) {
  const gate = await requireTier(request, "PRO");
  if (gate instanceof NextResponse) return gate;
  const { auth } = gate;

  const limited = await checkRateLimit(request, {
    key: "upload", limit: 10, windowSeconds: 300, identifier: auth.tenantId,
  });
  if (limited) return limited;

  try {
    const formData = await request.formData();
    const { url: logoUrl } = await saveUploadedImage(formData.get("file") as File | null, "logo");
    await prisma.tenant.update({ where: { id: auth.tenantId }, data: { logoUrl } });
    return NextResponse.json({ success: true, logoUrl });
  } catch (err) {
    return errorResponse(err, "[UploadLogo/POST]", "Failed to upload logo");
  }
}
