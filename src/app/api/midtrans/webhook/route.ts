import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimit";
import { verifyMidtransSignature } from "@/lib/midtrans";
import { applyMidtransUpdate, credentialsForOrder } from "@/server/services/paymentService";

export async function POST(request: NextRequest) {
  // Webhook publik: limit longgar agar retry resmi Midtrans tidak terpotong.
  const limited = await checkRateLimit(request, { key: "midtrans-webhook", limit: 120, windowSeconds: 60 });
  if (limited) return limited;

  try {
    const payload = await request.json();
    const {
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signatureKey,
      transaction_id: transactionId,
      transaction_status: transactionStatus,
    } = payload;

    const fields = [orderId, statusCode, grossAmount, signatureKey, transactionId, transactionStatus];
    if (fields.some((f) => typeof f !== "string" || !f)) {
      return NextResponse.json({ error: "Incomplete payload" }, { status: 400 });
    }

    // 1. Tanda tangan diverifikasi dengan server key pemilik order (tenant atau platform)
    const credentials = await credentialsForOrder(orderId);
    if (
      !credentials?.serverKey ||
      !verifyMidtransSignature(credentials.serverKey, orderId, statusCode, grossAmount, signatureKey)
    ) {
      console.warn(`[Midtrans Webhook] Tanda tangan tidak valid untuk order: ${orderId}`);
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    // 2. Satu transaksi mengirim beberapa status (pending lalu settlement) dengan
    //    transaction_id yang sama, jadi status harus ikut jadi kunci idempotensi.
    const eventId = `${transactionId}:${transactionStatus}`;
    if (await prisma.webhookEvent.findUnique({ where: { eventId } })) {
      return NextResponse.json({ message: "Already processed" });
    }

    // 3. Proses dulu, baru catat: bila gagal, retry Midtrans tetap diproses.
    await applyMidtransUpdate({
      orderId,
      transactionStatus,
      fraudStatus: payload.fraud_status,
      transactionId,
      grossAmount,
    });
    await prisma.webhookEvent.createMany({
      data: [{ provider: "MIDTRANS", eventId, payload }],
      skipDuplicates: true,
    });

    return NextResponse.json({ success: true, message: "Webhook processed successfully" });
  } catch (err) {
    console.error("[Midtrans Webhook Error]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
