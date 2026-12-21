import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/appUrl";
import { sendVerificationEmail, sendPasswordResetEmail } from "@/lib/resend";

export async function findUserByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    include: { tenant: { include: { subscription: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function issueEmailVerification(user: { id: string; email: string; name: string }) {
  const verificationToken = randomBytes(32).toString("hex");
  await prisma.user.update({
    where: { id: user.id },
    data: { verificationToken, verificationTokenExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
  });
  await sendVerificationEmail({
    to: user.email,
    name: user.name,
    verifyUrl: `${appUrl()}/api/auth/verify-email?token=${verificationToken}`,
  });
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Selalu selesai tanpa error agar tidak membocorkan email mana yang terdaftar.
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await findUserByEmail(email);
  if (!user) return;
  const token = randomBytes(32).toString("hex");
  await prisma.user.update({
    where: { id: user.id },
    data: { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000) },
  });
  await sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl: `${appUrl()}/reset-password?token=${token}` });
}

export async function resetPassword(token: string, passwordHash: string): Promise<boolean> {
  const result = await prisma.user.updateMany({
    where: { resetTokenHash: hashToken(token), resetTokenExpiresAt: { gt: new Date() } },
    data: {
      passwordHash,
      resetTokenHash: null,
      resetTokenExpiresAt: null,
      refreshToken: null,
      sessionVersion: { increment: 1 },
      // Menerima link di kotak masuk membuktikan kepemilikan email.
      emailVerifiedAt: new Date(),
    },
  });
  return result.count === 1;
}
