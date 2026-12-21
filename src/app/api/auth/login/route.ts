import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { isAccountBlocked, startSession } from "@/lib/auth";
import { loginSchema } from "@/lib/validators";
import { checkRateLimit } from "@/lib/rateLimit";
import { findUserByEmail } from "@/server/services/authService";

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, { key: "login", limit: 10, windowSeconds: 60 });
  if (limited) return limited;

  try {
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 400 });
    }
    const { email, password } = parsed.data;

    const user = await findUserByEmail(email);
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
    }

    if (isAccountBlocked(user)) {
      return NextResponse.json(
        { error: "Your account is suspended because this workspace is no longer on the BUSINESS plan. Please contact your workspace owner." },
        { status: 403 }
      );
    }

    const response = NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      tenant: { id: user.tenant.id, name: user.tenant.name, slug: user.tenant.slug },
    });
    await startSession(response, user);
    return response;
  } catch (err) {
    console.error("[Auth/Login]", err);
    return NextResponse.json({ error: "Something went wrong, please try again" }, { status: 500 });
  }
}
