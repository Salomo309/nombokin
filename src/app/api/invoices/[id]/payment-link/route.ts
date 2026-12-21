import { NextRequest, NextResponse } from "next/server";
import { requireTier } from "@/lib/guards";
import { errorResponse } from "@/lib/errors";
import { createPaymentLink } from "@/server/services/paymentService";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gate = await requireTier(request, "PRO");
  if (gate instanceof NextResponse) return gate;
  const { auth } = gate;

  try {
    const limited = await checkRateLimit(request, { key: "payment-link", limit: 30, windowSeconds: 60 });
    if (limited) return limited;

    const paymentUrl = await createPaymentLink(id, auth.tenantId);
    return NextResponse.json({ paymentUrl });
  } catch (err) {
    return errorResponse(err, "[PaymentLink/POST]", "Failed to create payment link");
  }
}
