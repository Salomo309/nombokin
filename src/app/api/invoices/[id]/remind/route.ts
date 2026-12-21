import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/appUrl";
import { errorResponse, AppError } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rateLimit";
import { isPayable } from "@/lib/invoiceStatus";
import { buildWhatsAppLink, formatRupiah, formatDate } from "@/lib/utils";
import { sendOverdueReminderEmail } from "@/lib/resend";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { id, tenantId: auth.tenantId, isDeleted: false },
      include: { customer: true, tenant: true },
    });
    if (!invoice) throw new AppError("Invoice not found", 404);
    if (invoice.type !== "INVOICE" || !isPayable(invoice.status)) {
      throw new AppError("Reminders are only for sent or overdue invoices");
    }

    const shareLink = `${appUrl()}/i/${invoice.shareToken}`;
    const formattedTotal = formatRupiah(Number(invoice.total));
    const formattedDueDate = formatDate(invoice.dueDate);

    // Email dikirim atas nama platform: hanya akun terverifikasi, dan dibatasi.
    let emailSent = false;
    if (invoice.customer?.email) {
      const sender = await prisma.user.findUnique({
        where: { id: auth.userId },
        select: { emailVerifiedAt: true },
      });
      if (sender?.emailVerifiedAt) {
        const limited =
          (await checkRateLimit(request, { key: "remind-invoice", limit: 1, windowSeconds: 600, identifier: invoice.id })) ??
          (await checkRateLimit(request, { key: "remind-tenant", limit: 30, windowSeconds: 86400, identifier: auth.tenantId }));
        if (limited) return limited;
        await sendOverdueReminderEmail({
          to: invoice.customer.email,
          customerName: invoice.customer.name,
          invoiceNumber: invoice.number,
          amount: formattedTotal,
          dueDate: formattedDueDate,
          shareLink,
          tenantName: invoice.tenant.name,
        });
        emailSent = true;
      }
    }

    let waLink: string | null = null;
    if (invoice.customer?.whatsapp) {
      const message = `Halo ${invoice.customer.name}, ini pengingat ramah untuk pembayaran invoice *${invoice.number}* sebesar *${formattedTotal}* dari *${invoice.tenant.name}* yang jatuh tempo pada *${formattedDueDate}*.\n\nAnda dapat melihat detail tagihan dan melakukan pembayaran langsung via QRIS/VA melalui tautan berikut:\n${shareLink}\n\nTerima kasih! 🙏`;
      waLink = buildWhatsAppLink(invoice.customer.whatsapp, message);
    }

    return NextResponse.json({ success: true, shareLink, waLink, emailSent });
  } catch (err) {
    return errorResponse(err, "[Remind/POST]", "Failed to send reminder");
  }
}
