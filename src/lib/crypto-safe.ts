import crypto from "crypto";

// Perbandingan string tahan timing attack.
//
// crypto.timingSafeEqual mensyaratkan kedua buffer berpanjang sama, jadi kita
// hash dulu dengan SHA-256 (panjang tetap 32 byte). Hashing sekaligus menutup
// kebocoran panjang input asli. String non-ASCII dinormalisasi ke UTF-8 supaya
// perbandingan tidak bisa gagal hanya karena encoding berbeda.
export function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}