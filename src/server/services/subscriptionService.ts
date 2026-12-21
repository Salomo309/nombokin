import { prisma } from "@/lib/prisma";
import { createSnapTransaction, platformCredentials, snapHost } from "@/lib/midtrans";
import { AppError } from "@/lib/errors";
import { generateShareToken } from "@/lib/utils";
import { getPrice, intervalShort, PRICING, type BillingInterval, type PaidTier } from "@/lib/pricing";
import { computePeriodEnd, effectiveTier, TIER_RANK } from "@/lib/subscription";
import { withTenantLock, type Tx } from "@/server/services/locks";
import { updateOverdueInvoices } from "@/server/services/invoiceService";

export type DowngradeTier = "FREE" | "PRO";

// Suspend hanya MEMBER (OWNER dan ADMIN dikecualikan — keputusan produk).
async function suspendMembers(tx: Tx, tenantId: string): Promise<void> {
  await tx.user.updateMany({ where: { tenantId, role: "MEMBER" }, data: { status: "SUSPENDED" } });
  await tx.inviteToken.deleteMany({ where: { tenantId } });
}

export interface UpgradeOrderInput {
  tenantId: string;
  userId: string;
  tier: PaidTier;
  interval: BillingInterval;
  customerName: string;
  customerEmail?: string;
}

export interface UpgradeOrder {
  orderId: string;
  token: string;
  redirectUrl: string;
  snapScriptUrl: string;
  clientKey: string;
}

export async function createUpgradeOrder(input: UpgradeOrderInput): Promise<UpgradeOrder> {
  const { tenantId, userId, tier, interval } = input;

  const subscription = await prisma.subscription.findUnique({ where: { tenantId } });
  if (TIER_RANK[effectiveTier(subscription)] > TIER_RANK[tier]) {
    throw new AppError("You are on a higher plan. Use downgrade instead.");
  }

  const price = getPrice(tier, interval);
  const label = `Langganan Nombokin ${tier} (${interval === "MONTHLY" ? "Bulanan" : "Tahunan"})`;
  // Midtrans order_id max 50 chars. Format: SUB-{tier}-{M|Y}-{tenantId}-{token}
  const orderId = `SUB-${tier}-${intervalShort(interval)}-${tenantId}-${generateShareToken()
    .replace(/[-_]/g, "")
    .slice(0, 8)}`;

  const credentials = platformCredentials();
  const snap = await createSnapTransaction(credentials, {
    orderId,
    grossAmount: price,
    customerName: input.customerName,
    customerEmail: input.customerEmail,
    items: [{ id: `${tier}-${interval}`, name: label.slice(0, 50), price, quantity: 1 }],
  });

  await prisma.payment.create({
    data: {
      tenantId, userId, orderId,
      type: "SUBSCRIPTION",
      status: "PENDING",
      amount: price,
      tier, interval,
      gateway: "PLATFORM",
      description: label,
    },
  });

  return {
    orderId,
    token: snap.token,
    redirectUrl: snap.redirect_url,
    snapScriptUrl: `${snapHost(credentials)}/snap/snap.js`,
    clientKey: credentials.clientKey,
  };
}

// Aktivasi dari webhook ATAU konfirmasi manual. Satu order hanya berlaku sekali.
export async function activateSubscription(data: {
  orderId: string;
  transactionId: string;
  grossAmount?: string;
}): Promise<void> {
  const { orderId, transactionId } = data;
  const payment = await prisma.payment.findUnique({ where: { orderId } });
  if (!payment || payment.type !== "SUBSCRIPTION" || !payment.tier || payment.tier === "FREE") {
    console.warn(`[Payment] Unknown subscription order: ${orderId}`);
    return;
  }
  if (data.grossAmount !== undefined && Number(data.grossAmount) < Number(payment.amount)) {
    console.warn(`[Payment] Nominal kurang untuk ${orderId}: ${data.grossAmount} < ${payment.amount}`);
    return;
  }

  const tier = payment.tier;
  const interval = payment.interval === "YEARLY" ? "YEARLY" : "MONTHLY";
  const { tenantId } = payment;

  await withTenantLock(tenantId, async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { orderId, status: { not: "SUCCESS" } },
      data: { status: "SUCCESS", transactionId },
    });
    if (claimed.count === 0) return;

    const current = await tx.subscription.findUnique({ where: { tenantId } });
    const currentPeriodEnd = computePeriodEnd({
      current,
      newTier: tier,
      durationDays: interval === "MONTHLY" ? 30 : 365,
      monthlyPrice: { PRO: PRICING.PRO.MONTHLY, BUSINESS: PRICING.BUSINESS.MONTHLY },
    });
    const values = { tier, status: "ACTIVE" as const, currentPeriodEnd, midtransSubscriptionId: transactionId };
    await tx.subscription.upsert({ where: { tenantId }, update: values, create: { tenantId, ...values } });

    // Tim hanya ada di BISNIS: pulihkan atau bekukan anggota sesuai paket yang dibeli.
    if (tier === "BUSINESS") {
      await tx.user.updateMany({ where: { tenantId, status: "SUSPENDED" }, data: { status: "ACTIVE" } });
    } else {
      await suspendMembers(tx, tenantId);
    }
    console.log(`[Payment] Tenant ${tenantId} upgraded to ${tier} until ${currentPeriodEnd.toISOString()}`);
  });
}

// ---- Batalkan payment PENDING milik tenant (user menutup popup Snap) ----
export async function cancelPendingPayment(tenantId: string, orderId: string): Promise<boolean> {
  const payment = await prisma.payment.findFirst({ where: { orderId, tenantId, type: "SUBSCRIPTION" } });
  if (!payment) return false;
  if (payment.status === "PENDING") {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "CANCELLED" } });
  }
  return true;
}

// ---- Downgrade tenant: turunkan tier + bekukan anggota + hanguskan invite ----
export async function handleTenantDowngrade(tenantId: string, targetTier: DowngradeTier): Promise<void> {
  await withTenantLock(tenantId, async (tx) => {
    await tx.subscription.upsert({
      where: { tenantId },
      update: {
        tier: targetTier,
        status: "ACTIVE",
        currentPeriodEnd: targetTier === "FREE" ? null : undefined,
      },
      create: { tenantId, tier: targetTier, status: "ACTIVE" },
    });
    await suspendMembers(tx, tenantId);
  });
  console.log(`[Subscription] Tenant ${tenantId} downgraded to ${targetTier}, members suspended`);
}

// ---- Sapu subscription + invite kedaluwarsa, dan tandai invoice jatuh tempo (idempoten) ----
export async function sweepExpiredSubscriptions(): Promise<{
  downgraded: number;
  invitesCleaned: number;
  overdue: number;
}> {
  const now = new Date();
  let downgraded = 0;

  const expired = await prisma.subscription.findMany({
    where: { tier: { not: "FREE" }, status: "ACTIVE", currentPeriodEnd: { lt: now } },
    select: { tenantId: true },
  });
  for (const sub of expired) {
    try {
      await handleTenantDowngrade(sub.tenantId, "FREE");
      downgraded += 1;
    } catch (err) {
      console.error(`[Subscription] Sweep failed for tenant ${sub.tenantId}:`, err);
    }
  }

  const invites = await prisma.inviteToken.deleteMany({ where: { expiresAt: { lt: now } } });
  const overdue = await updateOverdueInvoices();
  return { downgraded, invitesCleaned: invites.count, overdue };
}
