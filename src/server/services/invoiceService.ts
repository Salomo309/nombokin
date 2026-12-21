import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { generateInvoiceNumber, generateShareToken } from "@/lib/utils";
import { dateInJakarta, addDays, startOfMonthJakarta, todayAsStoredDate } from "@/lib/dates";
import { effectiveTier } from "@/lib/subscription";
import { allowedStatuses } from "@/lib/invoiceStatus";
import type { InvoiceInput } from "@/lib/validators";
import { withTenantLock, type Tx } from "@/server/services/locks";
import { InvoiceStatus, InvoiceType } from "@prisma/client";

export interface InvoiceListFilter {
  type: InvoiceType;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

function clampInt(value: number | undefined, fallback: number, max: number): number {
  return Number.isInteger(value) && value! > 0 ? Math.min(value!, max) : fallback;
}

// Tandai invoice terkirim yang lewat jatuh tempo.
export async function updateOverdueInvoices(tenantId?: string): Promise<number> {
  const result = await prisma.invoice.updateMany({
    where: {
      ...(tenantId ? { tenantId } : {}),
      type: "INVOICE",
      status: "SENT",
      dueDate: { lt: todayAsStoredDate() },
      isDeleted: false,
    },
    data: { status: "OVERDUE" },
  });
  return result.count;
}

export async function listInvoices(tenantId: string, filter: InvoiceListFilter) {
  const type = Object.values(InvoiceType).includes(filter.type) ? filter.type : "INVOICE";
  const status = Object.values(InvoiceStatus).find((s) => s === filter.status);
  const search = filter.search ?? "";
  const page = clampInt(filter.page, 1, 100000);
  const limit = clampInt(filter.limit, 20, 100);

  await updateOverdueInvoices(tenantId);

  const where = {
    tenantId,
    type,
    isDeleted: false,
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { number: { contains: search, mode: "insensitive" as const } },
            { customer: { name: { contains: search, mode: "insensitive" as const } } },
            { customer: { company: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      include: { customer: true, items: { select: { id: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.invoice.count({ where }),
  ]);

  return { invoices, total, page, limit };
}

export async function getInvoiceDetail(tenantId: string, id: string) {
  await updateOverdueInvoices(tenantId);
  const invoice = await prisma.invoice.findFirst({
    where: { id, tenantId, isDeleted: false },
    include: {
      customer: true,
      items: { orderBy: { sortOrder: "asc" } },
      tenant: { include: { subscription: true } },
    },
  });
  if (!invoice) return null;

  // Jangan pernah mengirim kunci Midtrans (walau terenkripsi) ke browser.
  const { tenant, ...rest } = invoice;
  return {
    ...rest,
    tenant: {
      name: tenant.name,
      logoUrl: tenant.logoUrl,
      letterheadSignature: tenant.letterheadSignature,
      watermarkText: tenant.watermarkText,
      onlinePaymentReady: !!tenant.midtransServerKeyEnc,
      subscription: { tier: effectiveTier(tenant.subscription) },
    },
  };
}

const FREE_TIER_LIMIT = 5;

export async function checkInvoiceLimit(
  tenantId: string,
  db: Tx = prisma
): Promise<{ allowed: boolean; count: number; limit: number }> {
  const subscription = await db.subscription.findUnique({ where: { tenantId } });
  if (effectiveTier(subscription) !== "FREE") {
    return { allowed: true, count: 0, limit: Infinity };
  }

  // Hitung semua invoice yang DIBUAT bulan ini (termasuk yang dihapus),
  // agar penghapusan tidak bisa dipakai untuk melampaui kuota bulanan.
  const count = await db.invoice.count({
    where: { tenantId, type: "INVOICE", createdAt: { gte: startOfMonthJakarta() } },
  });
  return { allowed: count < FREE_TIER_LIMIT, count, limit: FREE_TIER_LIMIT };
}

async function assertQuota(tx: Tx, tenantId: string): Promise<void> {
  const quota = await checkInvoiceLimit(tenantId, tx);
  if (!quota.allowed) throw new AppError("Free invoice limit reached", 403, "LIMIT_EXCEEDED");
}

// Wajib dipanggil di dalam withTenantLock agar nomor tidak bentrok.
async function nextNumber(tx: Tx, tenantId: string, type: InvoiceType): Promise<string> {
  const year = Number(dateInJakarta().slice(0, 4));
  const prefix = generateInvoiceNumber(type, 0, year).slice(0, -4);
  const rows = await tx.invoice.findMany({
    where: { tenantId, number: { startsWith: prefix } },
    select: { number: true },
  });
  const last = rows.reduce((max, r) => Math.max(max, parseInt(r.number.slice(prefix.length), 10) || 0), 0);
  return generateInvoiceNumber(type, last + 1, year);
}

function totals(input: InvoiceInput) {
  const subtotal = input.items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
  const afterDiscount = subtotal - subtotal * (input.discountPercent / 100);
  return { subtotal, total: afterDiscount + afterDiscount * (input.taxPercent / 100) };
}

function itemRows(input: InvoiceInput) {
  return input.items.map((item, index) => ({
    description: item.description,
    qty: item.qty,
    unitPrice: item.unitPrice,
    total: item.qty * item.unitPrice,
    sortOrder: index,
  }));
}

// Pelanggan harus milik tenant yang sama; atau buat baru dari isian inline.
async function resolveCustomer(tx: Tx, tenantId: string, input: InvoiceInput): Promise<string | undefined> {
  if (input.customerId) {
    const owned = await tx.customer.findFirst({
      where: { id: input.customerId, tenantId },
      select: { id: true },
    });
    if (!owned) throw new AppError("Customer not found", 404);
    return owned.id;
  }
  if (!input.customerName) return undefined;
  const customer = await tx.customer.create({
    data: {
      tenantId,
      name: input.customerName,
      company: input.customerCompany,
      email: input.customerEmail || undefined,
      whatsapp: input.customerWhatsapp,
    },
  });
  return customer.id;
}

export async function createInvoice(tenantId: string, input: InvoiceInput) {
  return withTenantLock(tenantId, async (tx) => {
    if (input.type === "INVOICE") await assertQuota(tx, tenantId);
    const customerId = await resolveCustomer(tx, tenantId, input);
    return tx.invoice.create({
      data: {
        tenantId,
        customerId,
        number: await nextNumber(tx, tenantId, input.type),
        type: input.type,
        status: "DRAFT",
        issueDate: new Date(input.issueDate),
        dueDate: new Date(input.dueDate),
        ...totals(input),
        discountPercent: input.discountPercent,
        taxPercent: input.taxPercent,
        currency: "IDR",
        notes: input.notes,
        terms: input.terms,
        shareToken: generateShareToken(),
        items: { create: itemRows(input) },
      },
      include: { items: true, customer: true },
    });
  });
}

export async function updateInvoice(invoiceId: string, tenantId: string, input: InvoiceInput) {
  return withTenantLock(tenantId, async (tx) => {
    const existing = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId, isDeleted: false } });
    if (!existing) throw new AppError("Invoice not found", 404);
    if (existing.status !== "DRAFT") throw new AppError("Sent or paid invoices cannot be edited");

    const customerId = await resolveCustomer(tx, tenantId, input);
    await tx.invoiceItem.deleteMany({ where: { invoiceId } });
    return tx.invoice.update({
      where: { id: invoiceId },
      data: {
        customerId: customerId ?? null,
        issueDate: new Date(input.issueDate),
        dueDate: new Date(input.dueDate),
        ...totals(input),
        discountPercent: input.discountPercent,
        taxPercent: input.taxPercent,
        notes: input.notes,
        terms: input.terms,
        // Nominal bisa berubah: link bayar lama tidak boleh dipakai lagi.
        midtransOrderId: null,
        midtransPaymentUrl: null,
        items: { create: itemRows(input) },
      },
      include: { items: true, customer: true },
    });
  });
}

export async function softDeleteInvoice(invoiceId: string, tenantId: string): Promise<void> {
  await withTenantLock(tenantId, async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId, isDeleted: false } });
    if (!invoice) throw new AppError("Invoice not found", 404);
    if (invoice.status === "PAID") throw new AppError("Paid invoices cannot be deleted");
    await tx.invoice.update({ where: { id: invoiceId }, data: { isDeleted: true } });
  });
}

export async function updateInvoiceStatus(
  invoiceId: string,
  tenantId: string,
  status: InvoiceStatus
): Promise<void> {
  await withTenantLock(tenantId, async (tx) => {
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId, isDeleted: false } });
    if (!invoice) throw new AppError("Invoice not found", 404);
    if (invoice.status === status) return;
    if (!allowedStatuses(invoice.status, invoice.type).includes(status)) {
      throw new AppError(
        invoice.status === "PAID" ? "Paid invoices cannot be changed" : "This status change is not allowed"
      );
    }

    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status,
        paidAt: status === "PAID" ? new Date() : null,
        ...(status === "DRAFT" ? { midtransOrderId: null, midtransPaymentUrl: null } : {}),
      },
    });
    if (status === "PAID") {
      await tx.payment.updateMany({
        where: { invoiceId, tenantId, paymentMethod: "MANUAL", status: "PENDING" },
        data: { status: "SUCCESS" },
      });
    }
  });
}

export async function markInvoiceSent(invoiceId: string, tenantId: string): Promise<void> {
  await prisma.invoice.updateMany({
    where: { id: invoiceId, tenantId, isDeleted: false, status: "DRAFT" },
    data: { status: "SENT" },
  });
}

function findSource(tx: Tx, tenantId: string, id: string) {
  return tx.invoice.findFirst({ where: { id, tenantId, isDeleted: false }, include: { items: true } });
}

async function copyInvoice(
  tx: Tx,
  tenantId: string,
  source: NonNullable<Awaited<ReturnType<typeof findSource>>>,
  type: InvoiceType
) {
  if (type === "INVOICE") await assertQuota(tx, tenantId);
  const today = dateInJakarta();
  return tx.invoice.create({
    data: {
      tenantId,
      customerId: source.customerId,
      number: await nextNumber(tx, tenantId, type),
      type,
      status: "DRAFT",
      issueDate: new Date(today),
      dueDate: new Date(addDays(today, 14)),
      subtotal: source.subtotal,
      discountPercent: source.discountPercent,
      taxPercent: source.taxPercent,
      total: source.total,
      currency: source.currency,
      notes: source.notes,
      terms: source.terms,
      shareToken: generateShareToken(),
      items: {
        create: source.items.map((item) => ({
          description: item.description,
          qty: item.qty,
          unitPrice: item.unitPrice,
          total: item.total,
          sortOrder: item.sortOrder,
        })),
      },
    },
    include: { items: true, customer: true },
  });
}

export async function duplicateInvoice(id: string, tenantId: string) {
  return withTenantLock(tenantId, async (tx) => {
    const source = await findSource(tx, tenantId, id);
    if (!source) throw new AppError("Invoice not found", 404);
    return copyInvoice(tx, tenantId, source, source.type);
  });
}

export async function convertQuotationToInvoice(quotationId: string, tenantId: string) {
  return withTenantLock(tenantId, async (tx) => {
    const source = await findSource(tx, tenantId, quotationId);
    if (!source || source.type !== "QUOTATION") throw new AppError("Quotation not found", 404);
    return copyInvoice(tx, tenantId, source, "INVOICE");
  });
}
