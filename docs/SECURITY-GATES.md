# Peta Gate — Server Action & Route (TASK-08, Okt 2026)

> Tujuan: satu daftar yang bisa diaudit ulang — setiap entry point tulis (Server Action
> dan API route) → lapisan service → gate tier/role/kuota.
> Legenda gate: **A** = auth (401), **R** = role, **T** = tier minimum, **Q** = kuota FREE,
> **—** = tidak ada gate kuota/tier (cukup auth).
> sumberTier: `src/lib/guards.ts` (`requireTier`/`requireRole`/`getTenantTier`), kuota:
> `checkInvoiceLimit()` di `src/server/services/invoiceService.ts:67`.

## 1. Server Action (`src/server/actions/*.ts`)

| Action | Lokasi | Service | Gate | Catatan |
|---|---|---|---|---|
| `updateProfileAction` | `settings.ts:8` | — (langsung `prisma.user.update`) | A | Mutation email/nama milik sendiri; tidak ada kuota/tier. Email unik dicek `settings.ts:16` |
| `updateCompanyAction` | `settings.ts:30` | — (langsung `prisma.tenant.update`) | A + **cabang tier** | `getTenantTier() !== "FREE"` di `settings.ts:41` **menurunkan nilai** (letterhead/watermark dipaksa default), bukan menolak 403. Konsisten dengan aturan "gate = tolak", tapi perilakunya silent-drop → catatan UX |
| `createInvoiceAction` | `invoice.ts:17` | `createInvoice` (`invoiceService.ts:128`) | A + **Q** | Q hanya untuk `type === "INVOICE"` (`invoiceService.ts:132`); quotation tidak dihitung |
| `updateInvoiceAction` | `invoice.ts:27` | `updateInvoice` (`invoiceService.ts:202`) | A | Syarat status: hanya `DRAFT` boleh diedit (`invoiceService.ts:212`). Tidak ada kuota (edit tidak menambah hitungan) |
| `softDeleteInvoiceAction` | `invoice.ts:37` | `softDeleteInvoice` (`invoiceService.ts:271`) | A | Larang hapus yang sudah `PAID` (`invoiceService.ts:279`); soft delete, kuota tetap terhitung |
| `duplicateInvoiceAction` | `invoice.ts:44` | **tidak ada** — query+create inline di action | A + **Q** | `checkInvoiceLimit` dipanggil manual di `invoice.ts:56`. Pelanggaran aturan service-layer: logika bisnis di dalam action |
| `convertQuotationToInvoiceAction` | `invoice.ts:96` | `convertQuotationToInvoice` (`invoiceService.ts:324`) | A + **Q** | Q di `invoiceService.ts:335` (hasilnya invoice INVOICE, jadi ikut terhitung) |
| `createCustomerAction` | `customer.ts:7` | — (langsung `prisma.customer.create`) | A | **Tanpa kuota**: FREE bisa buat pelanggan tanpa batas |
| `updateCustomerAction` | `customer.ts:26` | — (langsung `prisma.customer.update`) | A | Tenant-scoped via `findFirst` (`customer.ts:33`) |
| `deleteCustomerAction` | `customer.ts:50` | — (langsung `prisma.customer.delete`) | A | Tenant-scoped; cascade invoice kemungkinan |

**Ringkasan Server Action:** 10 action, 0 memakai `assertTierAction`. Paid-tier logic
hanya di `updateCompanyAction` (cabang, bukan gate). Empat action customer berstatus
**auth-only, tanpa cek kuota**.

## 2. API route — fitur berbayar (gate `T`)

| Endpoint | Lokasi | Gate | Service |
|---|---|---|---|
| `POST /api/upload/logo` | `upload/logo/route.ts:7` | **T** PRO (`requireTier`) | `saveUploadedImage` |
| `POST /api/invoices/[id]/payment-link` | `invoices/[id]/payment-link/route.ts:11` | **T** PRO + rate limit 30/mnt | `createPaymentLink` |
| `GET /api/reports/summary` | `reports/summary/route.ts:7` | **T** BUSINESS | `getReportSummary` |
| `GET /api/reports/export` | `reports/export/route.ts:7` | **T** BUSINESS | `buildReportCsv` |
| `POST /api/team/invite` | `team/invite/route.ts:19` | **R** OWNER/ADMIN + tier BUSINESS (`route.ts:23`) + rate limit 10/mnt | — (inline prisma) |
| `GET /api/i/[shareToken]/pdf` | `i/[shareToken]/pdf/route.ts:25` | publik + watermark bila tier FREE | — |
| `GET /api/invoices/[id]/pdf` | `invoices/[id]/pdf/route.ts:25` | A + watermark bila tier FREE | — |

## 3. API route — role gate

| Endpoint | Lokasi | Gate |
|---|---|---|
| `GET /api/admin/dashboard` | `admin/dashboard/route.ts:10` | **R** ADMIN |
| `GET /api/admin/users`, `GET /api/admin/payments` | `admin/users/route.ts:6`, `admin/payments/route.ts:6` | **R** ADMIN |
| `PATCH/DELETE /api/admin/users/[id]` | `admin/users/[id]/route.ts:8,65` | **R** ADMIN |
| `PATCH/DELETE /api/team/members/[id]` | `team/members/[id]/route.ts:12,65` | **R** OWNER/ADMIN (tanpa cek tier BUSINESS) |
| `POST /api/billing/upgrade`, `/confirm`, `/subscription/cancel`, `/subscription/downgrade` | `billing/upgrade/route.ts:12`, `billing/confirm/route.ts:21`, `billing/subscription/cancel/route.ts:10`, `billing/subscription/downgrade/route.ts:12` | **R** OWNER/ADMIN |

## 4. API route — auth-only, tanpa cek kuota (kandidat rate limit)

| Endpoint | Lokasi | Alasan belum berkuota |
|---|---|---|
| `POST /api/customers`, `PATCH/DELETE /api/customers/[id]` | `customers/route.ts:40`, `customers/[id]/route.ts:37,80` | Pelanggan tidak masuk kuota FREE 5 invoice/bulan |
| `POST /api/products`, `PATCH/DELETE /api/products/[id]` | `products/route.ts:25`, `products/[id]/route.ts:10,53` | Idem |
| `POST /api/payment-methods`, `PATCH/DELETE /api/payment-methods/[id]` | `payment-methods/route.ts:20`, `payment-methods/[id]/route.ts:13,42` | Manual payment memang dibuka semua tier (keputusan produk) |
| `POST /api/upload/qris` | `upload/qris/route.ts:7` | Semua tier boleh unggah QRIS (kebijakan, bukan celah) |
| `POST /api/invoices/[id]/check-status` | `invoices/[id]/check-status/route.ts:12` | Auth saja; **menembak API Midtrans tiap dipanggil → belum ada rate limit** (kandidat rate limit 30/mnt) |
| `POST /api/invoices/[id]/send`, `/remind`, `PATCH /status`, `/convert` | `send/route.ts:12`, `remind/route.ts:12`, `status/route.ts:12`, `convert/route.ts:10` | `convert` sudah Q di service; `remind` mengirim email tanpa rate limit |
| `GET /api/team/members` | `team/members/route.ts:7` | Auth saja; konsisten dengan "tab Tim hanya untuk tenant BISNIS" |

## 5. Titik kuota (satu-satunya di repo)

- `checkInvoiceLimit()` — `src/server/services/invoiceService.ts:67`, `FREE_TIER_LIMIT = 5` (`:64`),
  dihitung per tenant per bulan kalender, tipe `INVOICE`, termasuk yang sudah di-soft-delete (`:85-93`).
- Pemanggil: `createInvoice` (`:133`), `convertQuotationToInvoice` (`:335`),
  `duplicateInvoiceAction` (`server/actions/invoice.ts:56`), `POST /api/invoices` (`invoices/route.ts:44`).
- Tidak ada kuota untuk: quotation, pelanggan, produk, payment method.

## 6. Rate limit aktif (Redis, fail-open — `src/lib/rateLimit.ts:21`)

| Key | Limit | Endpoint |
|---|---|---|
| `login` | 10/mnt | `POST /api/auth/login` |
| `register` | 10/mnt | `POST /api/auth/register` |
| `verify-email-send` | 5/mnt | `POST /api/auth/verify-email/send` |
| `team-accept` | 10/mnt | `POST /api/team/accept` (publik) |
| `team-invite` | 10/mnt | `POST /api/team/invite` |
| `payment-link` | 30/mnt | `POST /api/invoices/[id]/payment-link` |
| `billing-confirm` | 30/mnt | `POST /api/billing/confirm` (polling settings) |
| `midtrans-webhook` | 120/mnt | `POST /api/midtrans/webhook` (publik) |
| `cron-subscriptions` | 20/mnt | `GET /api/cron/subscriptions` |

Belum ada rate limit: `POST /api/invoices/[id]/check-status` (menembak API Midtrans),
`POST /api/invoices/[id]/remind` (mengirim email), `POST /api/auth/change-password`.

## 7. Perbandingan rahasia (timing-safe)

`src/lib/crypto-safe.ts:8` — `timingSafeEqualString()` (SHA-256 kedua input lalu
`crypto.timingSafeEqual`). Dipakai di:
- `GET /api/cron/subscriptions` — bearer `CRON_SECRET` (`route.ts:26`)
- `verifyMidtransSignature()` — `src/lib/midtrans.ts:145`

## 8. Temuan untuk keputusan (bukan untuk diperbaiki diam-diam)

> Keputusan owner (Okt 2026): keempat temuan di bawah **dibiarkan** sebagai keputusan produk.
> Tidak ada perubahan kode sampai ada instruksi eksplisit.

1. `PATCH/DELETE /api/team/members/[id]` tidak cek tier BUSINESS, padahal `POST /api/team/invite` +
   `GET /api/team/members` mengasumsikan data tim hanya ada di BUSINESS. Risiko rendah (anggota
   tidak bisa dibuat tanpa BISNIS), tapi opticsnya tidak konsisten: gate tidak seragam.
2. Pelanggan & produk tidak pernah di-kuota → FREE bisa menyimpan data tanpa batas. Perlu
   keputusan produk: tambah kuota, atau dibiarkan (mitigasi: rate limit write).
3. `updateCompanyAction` menurunkan input diam-diam untuk FREE; bila produk mau "tolak dengan
   403 + pesan English" (pola `requireTier`), ubah ke `assertTierAction`/pengecekan di route.
4. `duplicateInvoiceAction` melanggar aturan service-layer (logika di action) — kandidat migrasi
   ke `duplicateInvoice()` di `invoiceService`.