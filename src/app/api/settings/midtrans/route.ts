import { NextRequest, NextResponse } from "next/server";
import { requireRole, requireTier } from "@/lib/guards";
import { errorResponse } from "@/lib/errors";
import { midtransSettingsSchema } from "@/lib/validators";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  getMidtransSettings,
  removeMidtransSettings,
  saveMidtransSettings,
} from "@/server/services/midtransSettingsService";

// Akun Midtrans milik tenant. Hanya OWNER/ADMIN; server key tidak pernah dikirim balik.
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ["OWNER", "ADMIN"]);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await getMidtransSettings(auth.tenantId));
}

export async function PUT(request: NextRequest) {
  const auth = await requireRole(request, ["OWNER", "ADMIN"]);
  if (auth instanceof NextResponse) return auth;
  const gate = await requireTier(request, "PRO");
  if (gate instanceof NextResponse) return gate;

  const limited = await checkRateLimit(request, {
    key: "midtrans-settings", limit: 10, windowSeconds: 300, identifier: auth.tenantId,
  });
  if (limited) return limited;

  try {
    const parsed = midtransSettingsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    }
    await saveMidtransSettings(auth.tenantId, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, "[MidtransSettings/PUT]", "Failed to save Midtrans keys");
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireRole(request, ["OWNER", "ADMIN"]);
  if (auth instanceof NextResponse) return auth;
  await removeMidtransSettings(auth.tenantId);
  return NextResponse.json({ ok: true });
}
