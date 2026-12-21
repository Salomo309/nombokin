import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { effectiveTier } from "@/lib/subscription";
import { MAX_TEAM_MEMBERS } from "@/lib/team";
import { withTenantLock } from "@/server/services/locks";
import { findUserByEmail, issueEmailVerification } from "@/server/services/authService";

export async function acceptInvite(input: {
  token: string;
  name: string;
  email: string;
  passwordHash: string;
}) {
  const invalid = () => new AppError("Invite link is invalid or expired");
  const invite = await prisma.inviteToken.findUnique({ where: { token: input.token } });
  if (!invite || invite.expiresAt < new Date()) throw invalid();
  if (await findUserByEmail(input.email)) throw new AppError("Email is already registered", 409);

  const user = await withTenantLock(invite.tenantId, async (tx) => {
    const subscription = await tx.subscription.findUnique({ where: { tenantId: invite.tenantId } });
    if (effectiveTier(subscription) !== "BUSINESS") {
      throw new AppError("Team members require a BUSINESS subscription", 403);
    }
    if ((await tx.user.count({ where: { tenantId: invite.tenantId } })) >= MAX_TEAM_MEMBERS) {
      throw new AppError(`Team limit reached (max ${MAX_TEAM_MEMBERS} members)`);
    }
    // Token sekali pakai: hanya satu permintaan yang berhasil menghapusnya.
    const claimed = await tx.inviteToken.deleteMany({ where: { id: invite.id } });
    if (claimed.count !== 1) throw invalid();

    // Email belum terbukti milik pendaftar, jadi tidak ditandai terverifikasi.
    return tx.user.create({
      data: {
        tenantId: invite.tenantId,
        email: input.email,
        name: input.name,
        passwordHash: input.passwordHash,
        role: invite.role,
      },
    });
  });

  await issueEmailVerification(user);
  return user;
}
