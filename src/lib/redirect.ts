// Validasi tujuan redirect (anti open-redirect).
//
// Aturan: hanya path internal yang diizinkan — harus mulai dengan satu "/".
// Tolak protocol-relative ("//evil.com"), backslash ("/\evil.com"), dan karakter
// kontrol/whitespace yang bisa dipakai menipu parser URL.

export const DEFAULT_REDIRECT = "/dashboard";

export function safeRedirectPath(
  value: string | null | undefined,
  fallback: string = DEFAULT_REDIRECT
): string {
  if (typeof value !== "string") return fallback;

  const raw = value.trim();
  if (!raw.startsWith("/")) return fallback;
  // "//host" dan "/\host" dibaca browser sebagai authority baru → open redirect.
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  //_ctl: CR/LF, tab, NUL, DEL.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;

  return raw;
}