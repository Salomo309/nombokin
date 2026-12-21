export type Tier = "FREE" | "PRO" | "BUSINESS";

export const TIER_RANK: Record<Tier, number> = { FREE: 0, PRO: 1, BUSINESS: 2 };

interface SubscriptionLike {
  tier: string;
  currentPeriodEnd?: Date | string | null;
}

export function isExpired(sub: SubscriptionLike | null | undefined, now: Date = new Date()): boolean {
  if (!sub || sub.tier === "FREE" || !sub.currentPeriodEnd) return false;
  return new Date(sub.currentPeriodEnd).getTime() < now.getTime();
}

// Tier yang benar-benar berlaku. Ditegakkan di sini supaya tidak bergantung pada cron.
export function effectiveTier(sub: SubscriptionLike | null | undefined, now: Date = new Date()): Tier {
  if (!sub || isExpired(sub, now)) return "FREE";
  return sub.tier as Tier;
}

const DAY = 24 * 60 * 60 * 1000;

// Perpanjangan tier sama menyambung; ganti tier mengonversi sisa hari menurut
// nilai harga, supaya pelanggan tidak kehilangan yang sudah dibayar.
export function computePeriodEnd(opts: {
  current: SubscriptionLike | null | undefined;
  newTier: Exclude<Tier, "FREE">;
  durationDays: number;
  monthlyPrice: Record<Exclude<Tier, "FREE">, number>;
  now?: Date;
}): Date {
  const now = opts.now ?? new Date();
  const current = opts.current;
  const currentTier = effectiveTier(current, now);
  let carriedMs = 0;
  if (currentTier !== "FREE" && current?.currentPeriodEnd) {
    const remaining = Math.max(0, new Date(current.currentPeriodEnd).getTime() - now.getTime());
    carriedMs = remaining * (opts.monthlyPrice[currentTier] / opts.monthlyPrice[opts.newTier]);
  }
  return new Date(now.getTime() + opts.durationDays * DAY + Math.round(carriedMs));
}
