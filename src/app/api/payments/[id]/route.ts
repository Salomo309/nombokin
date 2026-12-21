import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { errorResponse } from "@/lib/errors";
import { reviewManualPayment } from "@/server/services/paymentService";

// PATCH /api/payments/[id] — verifikasi konfirmasi transfer manual
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { id } = await params;

  const body = await request.json().catch(() => null);
  if (body?.action !== "approve" && body?.action !== "reject") {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  try {
    await reviewManualPayment(id, auth.tenantId, body.action);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, "[Payments/PATCH]", "Failed to review payment");
  }
}
