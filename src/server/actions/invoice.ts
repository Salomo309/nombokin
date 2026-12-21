"use server";

import { getAuthFromCookies } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { runAction } from "@/lib/actionResult";
import {
  softDeleteInvoice,
  duplicateInvoice,
  convertQuotationToInvoice,
} from "@/server/services/invoiceService";

async function requireSession() {
  const auth = await getAuthFromCookies();
  if (!auth) throw new AppError("Your session has expired, please sign in again", 401);
  return auth;
}

export async function softDeleteInvoiceAction(id: string) {
  return runAction(async () => {
    const auth = await requireSession();
    await softDeleteInvoice(id, auth.tenantId);
    return null;
  });
}

// Hanya kembalikan id: objek Prisma (Decimal) tidak bisa diserialisasi ke client.
export async function duplicateInvoiceAction(id: string) {
  return runAction(async () => {
    const auth = await requireSession();
    const copy = await duplicateInvoice(id, auth.tenantId);
    return { id: copy.id };
  });
}

export async function convertQuotationToInvoiceAction(id: string) {
  return runAction(async () => {
    const auth = await requireSession();
    const invoice = await convertQuotationToInvoice(id, auth.tenantId);
    return { id: invoice.id };
  });
}
