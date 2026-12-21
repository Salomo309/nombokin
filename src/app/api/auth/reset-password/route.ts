import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { resetPasswordSchema } from "@/lib/validators";
import { checkRateLimit } from "@/lib/rateLimit";
import { resetPassword } from "@/server/services/authService";

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, { key: "reset-password", limit: 10, windowSeconds: 300 });
  if (limited) return limited;

  try {
    const parsed = resetPasswordSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
    }
    const ok = await resetPassword(parsed.data.token, await bcrypt.hash(parsed.data.password, 12));
    if (!ok) return NextResponse.json({ error: "Reset link is invalid or expired" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Auth/ResetPassword]", err);
    return NextResponse.json({ error: "Something went wrong, please try again" }, { status: 500 });
  }
}
