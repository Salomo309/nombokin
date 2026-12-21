import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { getTransactionStatus } from "@/lib/midtrans";
import { decryptSecret, encryptSecret } from "@/lib/secretBox";
import { appUrl } from "@/lib/appUrl";

export async function getMidtransSettings(tenantId: string) {
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { midtransServerKeyEnc: true, midtransClientKey: true, midtransIsProduction: true },
  });
  return {
    configured: !!tenant.midtransServerKeyEnc,
    serverKeyHint: tenant.midtransServerKeyEnc
      ? `••••${decryptSecret(tenant.midtransServerKeyEnc).slice(-4)}`
      : null,
    clientKey: tenant.midtransClientKey ?? "",
    isProduction: tenant.midtransIsProduction,
    notificationUrl: `${appUrl()}/api/midtrans/webhook`,
  };
}

export async function saveMidtransSettings(
  tenantId: string,
  input: { serverKey: string; clientKey: string; isProduction: boolean }
) {
  // Uji key: order yang tidak ada dijawab 404 bila key benar, 401 bila salah.
  try {
    await getTransactionStatus(input, `NMB-KEYCHECK-${Date.now()}`);
  } catch (err) {
    console.warn("[MidtransSettings] Key check failed:", err instanceof Error ? err.message.slice(0, 40) : err);
    throw new AppError("Midtrans rejected this server key. Check the key and the Sandbox/Production mode.");
  }
  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      midtransServerKeyEnc: encryptSecret(input.serverKey),
      midtransClientKey: input.clientKey,
      midtransIsProduction: input.isProduction,
    },
  });
}

export async function removeMidtransSettings(tenantId: string) {
  await prisma.tenant.update({
    where: { id: tenantId },
    data: { midtransServerKeyEnc: null, midtransClientKey: null, midtransIsProduction: false },
  });
}
