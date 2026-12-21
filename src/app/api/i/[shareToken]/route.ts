import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, AppError } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rateLimit";
import { effectiveTier } from "@/lib/subscription";
import { isPayable } from "@/lib/invoiceStatus";
import { createPaymentLink } from "@/server/services/paymentService";
import { updateOverdueInvoices } from "@/server/services/invoiceService";

type Params = { params: Promise<{ shareToken: string }> };

// Halaman publik: kirim hanya kolom yang memang ditampilkan.
export async function GET(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, { key: "public-invoice", limit: 60, windowSeconds: 60 });
  if (limited) return limited;
  const { shareToken } = await params;

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { shareToken, isDeleted: false },
      include: {
        customer: { select: { name: true, company: true, email: true, whatsapp: true } },
        items: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, description: true, qty: true, unitPrice: true, total: true },
        },
        tenant: {
          include: {
            subscription: true,
            paymentMethods: {
              where: { isActive: true },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
              select: {
                id: true, type: true, bankName: true, accountNumber: true,
                accountHolder: true, qrisImageUrl: true,
              },
            },
          },
        },
      },
    });
    if (!invoice) throw new AppError("Invoice not found", 404);

    await updateOverdueInvoices(invoice.tenantId);
    const status =
      (await prisma.invoice.findUnique({ where: { id: invoice.id }, select: { status: true } }))?.status ??
      invoice.status;

    const pendingManual = await prisma.payment.findFirst({
      where: { invoiceId: invoice.id, status: "PENDING", paymentMethod: "MANUAL" },
      select: { id: true },
    });

    const tier = effectiveTier(invoice.tenant.subscription);
    const payable = invoice.type === "INVOICE" && isPayable(status);
    const { tenant } = invoice;

    return NextResponse.json({
      id: invoice.id,
      number: invoice.number,
      type: invoice.type,
      status,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      subtotal: invoice.subtotal,
      discountPercent: invoice.discountPercent,
      taxPercent: invoice.taxPercent,
      total: invoice.total,
      notes: invoice.notes,
      terms: invoice.terms,
      paidAt: invoice.paidAt,
      customer: invoice.customer,
      items: invoice.items,
      tenant: {
        name: tenant.name,
        logoUrl: tenant.logoUrl,
        letterheadSignature: tenant.letterheadSignature,
        watermarkText: tenant.watermarkText,
        subscription: { tier },
        paymentMethods: payable ? tenant.paymentMethods : [],
      },
      payable,
      canPayOnline: payable && tier !== "FREE" && !!tenant.midtransServerKeyEnc,
      hasPendingManual: !!pendingManual,
    });
  } catch (err) {
    return errorResponse(err, "[PublicInvoice/GET]", "Something went wrong");
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const limited = await checkRateLimit(request, { key: "public-pay", limit: 10, windowSeconds: 60 });
  if (limited) return limited;
  const { shareToken } = await params;

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { shareToken, isDeleted: false },
      include: { tenant: { include: { subscription: true } } },
    });
    if (!invoice) throw new AppError("Invoice not found", 404);
    if (!isPayable(invoice.status) || effectiveTier(invoice.tenant.subscription) === "FREE") {
      throw new AppError("Online payment is not available for this invoice", 403);
    }

    const paymentUrl = await createPaymentLink(invoice.id, invoice.tenantId);
    return NextResponse.json({ paymentUrl });
  } catch (err) {
    return errorResponse(err, "[PublicInvoice/POST]", "Failed to process payment");
  }
}
