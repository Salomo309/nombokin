import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { requireRole } from "@/lib/guards";
import { checkRateLimit } from "@/lib/rateLimit";
import { confirmMidtransOrder } from "@/server/services/paymentService";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/errors";

export async function POST(request: NextRequest) {
  // Setiap panggilan menembak API Midtrans — limit longgar agar polling
  // halaman settings tetap aman tanpa memblokir pengguna yang baru membayar.
  const limited = await checkRateLimit(request, {
    key: "billing-confirm",
    limit: 30,
    windowSeconds: 60,
  });
  if (limited) return limited;

  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const roleGate = await requireRole(request, ["OWNER", "ADMIN"]);
  if (roleGate instanceof NextResponse) return roleGate;

  try {
    const body = await request.json();
    const { orderId } = body as { orderId: string };

    if (!orderId) {
      return NextResponse.json({ error: "orderId is required" }, { status: 400 });
    }

    const payment = await prisma.payment.findFirst({
      where: { orderId, tenantId: auth.tenantId, type: "SUBSCRIPTION" },
    });

    if (!payment) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    if (payment.status === "SUCCESS") {
      return NextResponse.json({ paid: true, alreadyProcessed: true });
    }

    const result = await confirmMidtransOrder(orderId);

    if (!result.paid) {
      return NextResponse.json({ paid: false, status: result.status });
    }

    return NextResponse.json({ paid: true });
  } catch (err) {
    return errorResponse(err, "[BillingConfirm/POST]", "Failed to verify payment");
  }
}