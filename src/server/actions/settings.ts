"use server";

import { revalidatePath } from "next/cache";
import { getAuthFromCookies } from "@/lib/auth";
import { getTenantTier } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { runAction } from "@/lib/actionResult";
import { profileSettingsSchema } from "@/lib/validators";
import { issueEmailVerification } from "@/server/services/authService";

export async function updateProfileAction(data: { name: string; email: string }) {
  return runAction(async () => {
    const auth = await getAuthFromCookies();
    if (!auth) throw new AppError("Your session has expired, please sign in again", 401);

    const parsed = profileSettingsSchema.safeParse(data);
    if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "Invalid data");
    const { name, email } = parsed.data;

    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" }, id: { not: auth.userId } },
    });
    if (existing) throw new AppError("Email is already used by another user");

    const emailChanged = email !== auth.email.toLowerCase();
    const user = await prisma.user.update({
      where: { id: auth.userId },
      data: { name, email, ...(emailChanged ? { emailVerifiedAt: null } : {}) },
    });
    // Email baru harus dibuktikan lagi.
    if (emailChanged) await issueEmailVerification(user);

    revalidatePath("/settings");
    return null;
  });
}

export async function updateCompanyAction(data: {
  name: string;
  letterheadSignature?: string;
  watermarkText?: string;
}) {
  return runAction(async () => {
    const auth = await getAuthFromCookies();
    if (!auth) throw new AppError("Your session has expired, please sign in again", 401);
    if (!data.name?.trim()) throw new AppError("Business name is required");

    // Kop & watermark kustom fitur berbayar; untuk FREE nilai tersimpan dibiarkan.
    const isPaidTier = (await getTenantTier(auth.tenantId)) !== "FREE";

    await prisma.tenant.update({
      where: { id: auth.tenantId },
      data: {
        name: data.name.trim().slice(0, 120),
        ...(isPaidTier
          ? {
              letterheadSignature: data.letterheadSignature?.slice(0, 200) || null,
              watermarkText: data.watermarkText?.slice(0, 60) || "Dibuat dengan Nombokin",
            }
          : {}),
      },
    });

    revalidatePath("/settings");
    return null;
  });
}
