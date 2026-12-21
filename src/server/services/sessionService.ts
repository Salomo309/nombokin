import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAccountBlocked, startSession, verifyRefreshToken, REFRESH_COOKIE } from "@/lib/auth";

// Rotasi refresh token sekali pakai.
export async function rotateSession(
  request: NextRequest,
  response: NextResponse
): Promise<"ok" | "invalid" | "suspended"> {
  const token = request.cookies.get(REFRESH_COOKIE)?.value;
  const payload = token ? await verifyRefreshToken(token) : null;
  if (!payload) return "invalid";

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: { tenant: { include: { subscription: true } } },
  });
  if (!user || user.refreshToken !== token) return "invalid";
  if (isAccountBlocked(user)) return "suspended";

  await startSession(response, user);
  return "ok";
}
