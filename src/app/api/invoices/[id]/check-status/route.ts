import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { errorResponse } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rateLimit";
import { checkInvoicePayment } from "@/server/services/paymentService";

// POST /api/invoices/[id]/check-status — tanya status ke Midtrans lalu tandai lunas bila sudah bayar
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const limited = await checkRateLimit(request, {
    key: "check-status", limit: 20, windowSeconds: 60, identifier: auth.tenantId,
  });
  if (limited) return limited;

  try {
    return NextResponse.json(await checkInvoicePayment(id, auth.tenantId));
  } catch (err) {
    return errorResponse(err, "[InvoiceCheckStatus/POST]", "Failed to check payment status");
  }
}
