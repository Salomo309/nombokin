import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

// Serialisasi operasi per tenant (penomoran, kuota, anggota, aktivasi pembayaran).
export async function withTenantLock<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId}))`;
      return fn(tx);
    },
    { maxWait: 10000, timeout: 15000 }
  );
}
