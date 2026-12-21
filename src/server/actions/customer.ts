"use server";

import { getAuthFromCookies } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { runAction } from "@/lib/actionResult";
import { customerSchema, type CustomerInput } from "@/lib/validators";

async function requireSession() {
  const auth = await getAuthFromCookies();
  if (!auth) throw new AppError("Your session has expired, please sign in again", 401);
  return auth;
}

function customerData(input: CustomerInput) {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "Invalid data");
  return {
    name: parsed.data.name,
    company: parsed.data.company || null,
    email: parsed.data.email || null,
    whatsapp: parsed.data.whatsapp || null,
    notes: parsed.data.notes || null,
  };
}

export async function createCustomerAction(input: CustomerInput) {
  return runAction(async () => {
    const auth = await requireSession();
    const customer = await prisma.customer.create({
      data: { tenantId: auth.tenantId, ...customerData(input) },
    });
    return { id: customer.id };
  });
}

export async function updateCustomerAction(id: string, input: CustomerInput) {
  return runAction(async () => {
    const auth = await requireSession();
    const result = await prisma.customer.updateMany({
      where: { id, tenantId: auth.tenantId },
      data: customerData(input),
    });
    if (result.count === 0) throw new AppError("Customer not found", 404);
    return { id };
  });
}

export async function deleteCustomerAction(id: string) {
  return runAction(async () => {
    const auth = await requireSession();
    const result = await prisma.customer.deleteMany({ where: { id, tenantId: auth.tenantId } });
    if (result.count === 0) throw new AppError("Customer not found", 404);
    return { id };
  });
}
