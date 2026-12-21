import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getAuthFromRequest, startSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { changePasswordSchema } from "@/lib/validators";
import { sendPasswordChangedEmail } from "@/lib/resend";

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthFromRequest(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      );
    }

    const limited = await checkRateLimit(request, {
      key: "change-password", limit: 5, windowSeconds: 300, identifier: auth.userId,
    });
    if (limited) return limited;

    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
    });

    if (!user || !user.passwordHash) {
      return NextResponse.json(
        { error: "This account has no password yet. Use 'Lupa password' on the sign-in page." },
        { status: 400 }
      );
    }

    const passwordMatch = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );
    if (!passwordMatch) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Naikkan versi sesi: perangkat lain langsung keluar.
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    });

    await sendPasswordChangedEmail({
      to: user.email,
      customerName: user.name,
    });

    const response = NextResponse.json({ ok: true });
    await startSession(response, updated);
    return response;
  } catch (err) {
    console.error("[Auth/ChangePassword]", err);
    return NextResponse.json(
      { error: "Something went wrong, please try again" },
      { status: 500 }
    );
  }
}
