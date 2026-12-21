import { AppError } from "@/lib/errors";

// Next menyamarkan pesan Error dari Server Action di produksi, jadi kembalikan sebagai data.
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    if (err instanceof AppError) return { ok: false, error: err.message };
    console.error("[Action]", err);
    return { ok: false, error: "Something went wrong, please try again" };
  }
}
