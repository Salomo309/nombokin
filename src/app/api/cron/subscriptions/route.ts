import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqualString } from "@/lib/crypto-safe";
import { checkRateLimit } from "@/lib/rateLimit";
import { sweepExpiredSubscriptions } from "@/server/services/subscriptionService";

// GET /api/cron/subscriptions — sapu subscription kedaluwarsa (dipanggil crontab VPS).
// Proteksi: Authorization: Bearer <CRON_SECRET>. Idempoten, aman di-run berulang.
export async function GET(request: NextRequest) {
  // Batasi percobaan tebak bearer token. Longgar karena pemanggil resmi hanya
  // crontab (1x/jam), tapi menutupi brute force dari luar.
  const limited = await checkRateLimit(request, {
    key: "cron-subscriptions",
    limit: 20,
    windowSeconds: 60,
  });
  if (limited) return limited;

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Cron is not configured" }, { status: 503 });
  }

  const header = request.headers.get("authorization") ?? "";
  if (!timingSafeEqualString(header, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const result = await sweepExpiredSubscriptions();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[CronSubscriptions/GET]", err);
    return NextResponse.json({ error: "Sweep failed" }, { status: 500 });
  }
}
