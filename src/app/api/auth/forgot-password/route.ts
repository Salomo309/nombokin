import { NextRequest, NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/validators";
import { checkRateLimit } from "@/lib/rateLimit";
import { requestPasswordReset } from "@/server/services/authService";

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, { key: "forgot-password", limit: 5, windowSeconds: 300 });
  if (limited) return limited;

  const parsed = forgotPasswordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid email" }, { status: 400 });

  try {
    const perEmail = await checkRateLimit(request, {
      key: "forgot-password-email", limit: 3, windowSeconds: 3600, identifier: parsed.data.email,
    });
    if (!perEmail) await requestPasswordReset(parsed.data.email);
  } catch (err) {
    console.error("[Auth/ForgotPassword]", err);
  }
  return NextResponse.json({ ok: true });
}
