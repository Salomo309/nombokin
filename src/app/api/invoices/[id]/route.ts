import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { invoiceSchema } from "@/lib/validators";
import { errorResponse } from "@/lib/errors";
import { getInvoiceDetail, updateInvoice, softDeleteInvoice } from "@/server/services/invoiceService";

// GET /api/invoices/[id]
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const invoice = await getInvoiceDetail(auth.tenantId, id);

  if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

  return NextResponse.json(invoice);
}

// PATCH /api/invoices/[id]
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  try {
    const body = await request.json();
    const parsed = invoiceSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const invoice = await updateInvoice(id, auth.tenantId, parsed.data);
    return NextResponse.json(invoice);
  } catch (err) {
    return errorResponse(err, "[Invoice/PATCH]", "Failed to update invoice");
  }
}

// DELETE /api/invoices/[id] — soft delete
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  try {
    await softDeleteInvoice(id, auth.tenantId);
    return NextResponse.json({ message: "Invoice deleted" });
  } catch (err) {
    return errorResponse(err, "[Invoice/DELETE]", "Failed to delete invoice");
  }
}
