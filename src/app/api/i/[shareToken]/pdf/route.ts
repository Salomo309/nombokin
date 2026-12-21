import { NextRequest, NextResponse } from "next/server";
import { generateInvoicePDFBuffer } from "@/lib/pdf/template";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription";
import { checkRateLimit } from "@/lib/rateLimit";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shareToken: string }> }
) {
  const limited = await checkRateLimit(request, { key: "public-pdf", limit: 20, windowSeconds: 60 });
  if (limited) return limited;
  const { shareToken } = await params;

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { shareToken, isDeleted: false },
      include: {
        customer: true,
        items: { orderBy: { sortOrder: "asc" } },
        tenant: { include: { subscription: true } },
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const isWatermarked = effectiveTier(invoice.tenant.subscription) === "FREE";

    const buffer = await generateInvoicePDFBuffer(
      {
        number: invoice.number,
        type: invoice.type,
        status: invoice.status,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        subtotal: parseFloat(invoice.subtotal.toString()),
        discountPercent: parseFloat(invoice.discountPercent.toString()),
        taxPercent: parseFloat(invoice.taxPercent.toString()),
        total: parseFloat(invoice.total.toString()),
        notes: invoice.notes,
        terms: invoice.terms,
        customer: invoice.customer
          ? {
              name: invoice.customer.name,
              company: invoice.customer.company,
              email: invoice.customer.email,
              whatsapp: invoice.customer.whatsapp,
            }
          : null,
        items: invoice.items.map((item) => ({
          description: item.description,
          qty: parseFloat(item.qty.toString()),
          unitPrice: parseFloat(item.unitPrice.toString()),
          total: parseFloat(item.total.toString()),
        })),
      },
      {
        name: invoice.tenant.name,
        logoUrl: invoice.tenant.logoUrl,
        letterheadSignature: invoice.tenant.letterheadSignature,
        watermarkText: invoice.tenant.watermarkText,
      },
      { isWatermarked }
    );

    const filename = `${invoice.number}.pdf`;
    return new NextResponse(buffer as any, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    console.error("[PublicPDF/GET]", err);
    return NextResponse.json({ error: "Failed to download PDF" }, { status: 500 });
  }
}
