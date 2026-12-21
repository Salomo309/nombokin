import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSnapItems } from "@/lib/snapItems";
import { computePeriodEnd, effectiveTier } from "@/lib/subscription";
import { addDays, dateInJakarta, startOfMonthJakarta } from "@/lib/dates";
import { allowedStatuses, isPayable } from "@/lib/invoiceStatus";
import { csvCell } from "@/lib/csv";
import { decryptSecret, encryptSecret } from "@/lib/secretBox";
import { isPaymentFailed, isPaymentSuccessful } from "@/lib/midtrans";
import { safeRedirectPath } from "@/lib/redirect";
import { loginSchema, paymentMethodSchema } from "@/lib/validators";

const DAY = 86400000;
const price = { PRO: 29000, BUSINESS: 59000 };

test("item_details Midtrans selalu sama dengan gross_amount (diskon, PPN, qty desimal)", () => {
  const lines = [
    { id: "a", description: "Desain", qty: 1.5, total: 150000.75 },
    { id: "b", description: "Hosting", qty: 1, total: 99999.5 },
  ];
  for (const gross of [277500, 225000, 250001]) {
    const items = buildSnapItems(lines, gross);
    assert.equal(items.reduce((s, i) => s + i.price * i.quantity, 0), gross);
    assert.ok(items.every((i) => Number.isInteger(i.price) && i.name.length <= 50));
  }
});

test("langganan kedaluwarsa dianggap FREE tanpa menunggu cron", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  assert.equal(effectiveTier({ tier: "PRO", currentPeriodEnd: new Date("2026-06-14T00:00:00Z") }, now), "FREE");
  assert.equal(effectiveTier({ tier: "PRO", currentPeriodEnd: null }, now), "PRO");
  assert.equal(effectiveTier(null, now), "FREE");
});

test("perpanjangan menyambung sisa hari; pindah paket mengonversi nilainya", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const current = { tier: "PRO", currentPeriodEnd: new Date(now.getTime() + 10 * DAY) };
  const renewed = computePeriodEnd({ current, newTier: "PRO", durationDays: 30, monthlyPrice: price, now });
  assert.equal(renewed.getTime(), now.getTime() + 40 * DAY);
  const upgraded = computePeriodEnd({ current, newTier: "BUSINESS", durationDays: 30, monthlyPrice: price, now });
  const extraDays = (upgraded.getTime() - now.getTime()) / DAY - 30;
  assert.ok(extraDays > 4.9 && extraDays < 5);
});

test("tanggal dihitung menurut WIB", () => {
  const lateUtc = new Date("2026-06-30T18:00:00Z"); // 1 Juli 01:00 WIB
  assert.equal(dateInJakarta(lateUtc), "2026-07-01");
  assert.equal(startOfMonthJakarta(lateUtc).toISOString(), "2026-06-30T17:00:00.000Z");
  assert.equal(addDays("2026-12-25", 14), "2027-01-08");
});

test("status PAID final dan penawaran tidak bisa lunas", () => {
  assert.deepEqual(allowedStatuses("PAID", "INVOICE"), []);
  assert.ok(!allowedStatuses("DRAFT", "QUOTATION").includes("PAID"));
  assert.ok(isPayable("OVERDUE") && !isPayable("DRAFT") && !isPayable("CANCELLED"));
});

test("sel CSV berformula dinetralkan, angka negatif tetap", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvCell("-5000"), `"-5000"`);
  assert.equal(csvCell('a"b'), `"a""b"`);
});

test("server key tersimpan terenkripsi dan tahan manipulasi", () => {
  const boxed = encryptSecret("SB-Mid-server-contoh");
  assert.ok(!boxed.includes("contoh"));
  assert.equal(decryptSecret(boxed), "SB-Mid-server-contoh");
  const [iv, tag] = boxed.split(".");
  assert.throws(() => decryptSecret([iv, tag, Buffer.from("x").toString("base64")].join(".")));
});

test("status Midtrans, redirect, dan validasi input", () => {
  assert.ok(isPaymentSuccessful("settlement") && !isPaymentSuccessful("pending"));
  assert.ok(!isPaymentSuccessful("capture", "challenge"));
  assert.ok(isPaymentFailed("expire") && !isPaymentFailed("pending"));
  assert.equal(safeRedirectPath("//evil.example"), "/dashboard");
  assert.equal(loginSchema.parse({ email: " Raka@Example.TEST ", password: "x" }).email, "raka@example.test");
  assert.equal(
    paymentMethodSchema.safeParse({ type: "CUSTOM_QRIS", qrisImageUrl: "https://pelacak.example/x.png" }).success,
    false
  );
});
