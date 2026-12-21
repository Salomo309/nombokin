import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { invoiceSchema } from "@/lib/validators";
import { errorResponse } from "@/lib/errors";
import { createInvoice, listInvoices } from "@/server/services/invoiceService";
import type { InvoiceType } from "@prisma/client";

// GET /api/invoices — list with filter + search
export async function GET(request: NextRequest) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const { searchParams } = request.nextUrl;
  try {
    const result = await listInvoices(auth.tenantId, {
      type: (searchParams.get("type") ?? "INVOICE") as InvoiceType,
      status: searchParams.get("status") ?? undefined,
      search: searchParams.get("search") ?? "",
      page: Number(searchParams.get("page") ?? 1),
      limit: Number(searchParams.get("limit") ?? 20),
    });
    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err, "[Invoice/GET]", "Failed to load invoices");
  }
}

// POST /api/invoices — create
export async function POST(request: NextRequest) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  try {
    const parsed = invoiceSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid data", details: parsed.error.flatten() }, { status: 400 });
    }
    const invoice = await createInvoice(auth.tenantId, parsed.data);
    return NextResponse.json(invoice, { status: 201 });
  } catch (err) {
    return errorResponse(err, "[Invoice/POST]", "Failed to create invoice");
  }
}
