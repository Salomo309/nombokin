import { prisma } from "@/lib/prisma";
import {
  createSnapTransaction,
  getTransactionStatus,
  isPaymentFailed,
  isPaymentSuccessful,
  platformCredentials,
  tenantCredentials,
  type MidtransCredentials,
} from "@/lib/midtrans";
import { AppError } from "@/lib/errors";
import { buildSnapItems } from "@/lib/snapItems";
import { generateShareToken, formatRupiah } from "@/lib/utils";
import { sendPaymentConfirmationEmail } from "@/lib/resend";
import { redisDel } from "@/server/redis";
import { withTenantLock } from "@/server/services/locks";
import { activateSubscription } from "@/server/services/subscriptionService";

// Snap token berlaku 24 jam; link yang lebih muda dari ini dipakai ulang.
const LINK_REUSE_MS = 20 * 60 * 60 * 1000;

export async function invalidatePaymentCaches(tenantId: string): Promise<void> {
  await Promise.all([
    redisDel(`nombokin:payments:${tenantId}`),
    redisDel("nombokin:admin:dashboard"),
  ]);
}

export async function createPaymentLink(invoiceId: string, tenantId: string): Promise<string> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId, isDeleted: false },
    include: { customer: true, items: { orderBy: { sortOrder: "asc" } }, tenant: true },
  });

  if (!invoice) throw new AppError("Invoice not found", 404);
  if (invoice.type !== "INVOICE") throw new AppError("Only invoices can be paid online");
  if (invoice.status === "PAID") throw new AppError("Invoice is already paid");
  if (invoice.status === "CANCELLED" || invoice.status === "EXPIRED") {
    throw new AppError("Invoice is no longer payable");
  }

  const credentials = tenantCredentials(invoice.tenant);
  if (!credentials) {
    throw new AppError("Online payment is not set up yet. Add your Midtrans keys in Settings, tab Pembayaran.");
  }

  const total = Math.round(Number(invoice.total));
  if (total <= 0) throw new AppError("Invoice total must be greater than zero");

  if (invoice.midtransOrderId && invoice.midtransPaymentUrl) {
    const current = await prisma.payment.findUnique({ where: { orderId: invoice.midtransOrderId } });
    if (
      current?.status === "PENDING" &&
      current.gateway === "TENANT" &&
      Number(current.amount) === total &&
      Date.now() - current.createdAt.getTime() < LINK_REUSE_MS
    ) {
      return invoice.midtransPaymentUrl;
    }
  }

  // Order ID baru tiap percobaan: Midtrans menolak ID yang sudah pernah dipakai.
  const orderId = `NMB-${invoice.id}-${generateShareToken().replace(/[-_]/g, "").slice(0, 8)}`;

  await prisma.payment.create({
    data: {
      orderId,
      tenantId: invoice.tenantId,
      invoiceId: invoice.id,
      type: "INVOICE",
      status: "PENDING",
      amount: total,
      gateway: "TENANT",
      description: `Pembayaran ${invoice.number}`,
    },
  });

  let redirectUrl: string;
  try {
    const snap = await createSnapTransaction(credentials, {
      orderId,
      grossAmount: total,
      customerName: invoice.customer?.name ?? "Customer",
      customerEmail: invoice.customer?.email ?? undefined,
      items: buildSnapItems(
        invoice.items.map((i) => ({
          id: i.id,
          description: i.description,
          qty: Number(i.qty),
          total: Number(i.total),
        })),
        total
      ),
    });
    redirectUrl = snap.redirect_url;
  } catch (err) {
    await prisma.payment.update({ where: { orderId }, data: { status: "FAILED" } });
    console.error("[Payment] Gagal membuat transaksi Snap:", err);
    throw new AppError("The payment gateway rejected the request. Please check the Midtrans keys.", 502);
  }

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      midtransOrderId: orderId,
      midtransPaymentUrl: redirectUrl,
      ...(invoice.status === "DRAFT" ? { status: "SENT" as const } : {}),
    },
  });
  await invalidatePaymentCaches(tenantId);
  return redirectUrl;
}

// Kredensial sebuah order (juga kunci verifikasi webhook).
export async function credentialsForOrder(orderId: string): Promise<MidtransCredentials | null> {
  if (orderId.startsWith("SUB-")) return platformCredentials();
  const payment = await prisma.payment.findUnique({ where: { orderId }, include: { tenant: true } });
  if (payment?.gateway === "TENANT") return tenantCredentials(payment.tenant);
  // Link lama (sebelum akun per tenant) dibuat dengan akun platform.
  return platformCredentials();
}

export interface MidtransUpdate {
  orderId: string;
  transactionStatus: string;
  fraudStatus?: string;
  transactionId: string;
  grossAmount?: string;
}

async function settleInvoice(update: MidtransUpdate): Promise<void> {
  const { orderId, transactionId } = update;
  const known = await prisma.payment.findUnique({ where: { orderId } });
  const invoiceRef = known?.invoiceId
    ? await prisma.invoice.findUnique({ where: { id: known.invoiceId } })
    : await prisma.invoice.findFirst({ where: { midtransOrderId: orderId } });
  const tenantId = known?.tenantId ?? invoiceRef?.tenantId;
  if (!tenantId) {
    console.warn(`[Payment] Invoice not found for order_id: ${orderId}`);
    return;
  }

  const paidInvoiceId = await withTenantLock(tenantId, async (tx) => {
    const payment = await tx.payment.findUnique({ where: { orderId } });
    if (payment?.status === "SUCCESS") return null;

    const invoice = invoiceRef ? await tx.invoice.findUnique({ where: { id: invoiceRef.id } }) : null;
    const paidAmount = Number(update.grossAmount ?? payment?.amount ?? invoice?.total ?? 0);
    const underpaid = !!invoice && paidAmount < Math.round(Number(invoice.total));
    const label = invoice ? `Pembayaran ${invoice.number}` : orderId;

    await tx.payment.upsert({
      where: { orderId },
      update: {
        status: "SUCCESS",
        transactionId,
        amount: paidAmount,
        ...(underpaid ? { description: `${label} — nominal kurang dari total tagihan` } : {}),
      },
      create: {
        orderId,
        tenantId,
        invoiceId: invoice?.id,
        type: "INVOICE",
        status: "SUCCESS",
        amount: paidAmount,
        transactionId,
        description: label,
      },
    });

    if (!invoice || invoice.isDeleted || invoice.status === "PAID") return null;
    if (underpaid) {
      console.warn(`[Payment] Order ${orderId}: dibayar ${paidAmount}, total ${invoice.total}. Tidak ditandai lunas.`);
      return null;
    }
    await tx.invoice.update({ where: { id: invoice.id }, data: { status: "PAID", paidAt: new Date() } });
    return invoice.id;
  });

  await invalidatePaymentCaches(tenantId);
  if (!paidInvoiceId) return;

  const invoice = await prisma.invoice.findUnique({
    where: { id: paidInvoiceId },
    include: { customer: true, tenant: true },
  });
  console.log(`[Payment] Invoice ${invoice?.number} marked as PAID`);
  if (invoice?.customer?.email) {
    await sendPaymentConfirmationEmail({
      to: invoice.customer.email,
      customerName: invoice.customer.name,
      invoiceNumber: invoice.number,
      amount: formatRupiah(Number(invoice.total)),
      tenantName: invoice.tenant.name,
    });
  }
}

// Satu pintu untuk webhook dan pengecekan manual. Aman dipanggil berulang.
export async function applyMidtransUpdate(update: MidtransUpdate): Promise<{ paid: boolean }> {
  if (isPaymentSuccessful(update.transactionStatus, update.fraudStatus)) {
    if (update.orderId.startsWith("SUB-")) {
      await activateSubscription(update);
      const payment = await prisma.payment.findUnique({ where: { orderId: update.orderId } });
      if (payment) await invalidatePaymentCaches(payment.tenantId);
    } else {
      await settleInvoice(update);
    }
    return { paid: true };
  }

  if (isPaymentFailed(update.transactionStatus)) {
    const payment = await prisma.payment.findUnique({ where: { orderId: update.orderId } });
    if (payment?.status === "PENDING") {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      await invalidatePaymentCaches(payment.tenantId);
    }
  }
  return { paid: false };
}

export async function confirmMidtransOrder(orderId: string): Promise<{ paid: boolean; status?: string }> {
  const credentials = await credentialsForOrder(orderId);
  if (!credentials) throw new AppError("Midtrans keys are not configured");

  const status = await getTransactionStatus(credentials, orderId);
  const { paid } = await applyMidtransUpdate({
    orderId,
    transactionStatus: status.transaction_status,
    fraudStatus: status.fraud_status,
    transactionId: status.transaction_id,
    grossAmount: status.gross_amount,
  });
  return paid ? { paid } : { paid, status: status.transaction_status };
}

// Klien bisa membayar lewat link lama, jadi periksa beberapa percobaan terakhir.
export async function checkInvoicePayment(invoiceId: string, tenantId: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId, isDeleted: false },
    select: { status: true, midtransOrderId: true },
  });
  if (!invoice) throw new AppError("Invoice not found", 404);
  if (invoice.status === "PAID") return { paid: true, alreadyPaid: true };

  const attempts = await prisma.payment.findMany({
    where: { invoiceId, tenantId, type: "INVOICE", paymentMethod: null, status: { in: ["PENDING", "FAILED"] } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { orderId: true },
  });
  const orderIds = [...new Set([invoice.midtransOrderId, ...attempts.map((a) => a.orderId)])].filter(
    (id): id is string => !!id
  );
  if (orderIds.length === 0) throw new AppError("No online payment for this invoice");

  let lastStatus: string | undefined;
  for (const orderId of orderIds) {
    const result = await confirmMidtransOrder(orderId);
    if (result.paid) return { paid: true };
    lastStatus ??= result.status;
  }
  return { paid: false, status: lastStatus };
}

// Merchant memverifikasi konfirmasi transfer manual dari klien.
export async function reviewManualPayment(
  paymentId: string,
  tenantId: string,
  action: "approve" | "reject"
): Promise<void> {
  await withTenantLock(tenantId, async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, tenantId, paymentMethod: "MANUAL", status: "PENDING" },
    });
    if (!payment) throw new AppError("Pending payment not found", 404);

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: action === "approve" ? "SUCCESS" : "FAILED" },
    });
    if (action === "approve" && payment.invoiceId) {
      await tx.invoice.updateMany({
        where: { id: payment.invoiceId, tenantId, status: { not: "PAID" } },
        data: { status: "PAID", paidAt: new Date() },
      });
    }
  });
  await invalidatePaymentCaches(tenantId);
}
