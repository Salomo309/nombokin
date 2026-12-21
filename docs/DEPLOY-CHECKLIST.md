# Checklist Deploy Nombokin (tarball manual ke VPS)

> Alur tunggal deploy saat ini: tarball dari mesin lokal → `scp` → extract di app dir VPS →
> `npm run build` → `pm2 restart`. Tidak ada CI. Semua perintah di bawah sudah diuji di repo ini
> (repo `D:\Nombokin`), kecuali langkah VPS yang butuh akses root.

## 0. Pra-deploy (Wajib)

- [ ] `npx tsc --noEmit` — bersih.
- [ ] `npm run build` — sukses di mesin lokal (menangkap error CSP/config lebih awal).
- [ ] `npm audit` — `0 vulnerabilities` (repo memakai `overrides.deepmerge-ts` untuk menutup
      CVE stack-exhaustion yang ditarik Prisma CLI).
- [ ] `git status --short` — bersih atau perubahan sengaja tercatat.
- [ ] Smoke test lokal: `npm run start` → `GET /login` 200, `GET /api/i/<token>/pdf` 200.

## 1. Bikin tarball (dari root repo, PowerShell)

```powershell
tar --exclude=node_modules --exclude=.next --exclude=.git `
    --exclude=.env --exclude='.env.*' `
    --exclude=uploads --exclude='public/uploads' --exclude=.opencode `
    -czf "$env:TEMP\nombokin-deploy.tar.gz" -C "D:\Nombokin" .
```

Yang **harus** tertuang: `src/`, `public/` (kecuali uploads), `prisma/`, `docs/`, `scripts/`,
`package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`.

Yang **tidak boleh** ikut: `.env`, `.env.local`, `.env.*`, `node_modules/`, `.next/`, `.git/`,
`uploads/`, `public/uploads/`, `.opencode/`.

### Verifikasi isi tarball (wajib — jangan upload sebelum kosong)

```powershell
# 1a. tidak boleh ada satu pun baris (hasil kosong = aman)
tar -tzf "$env:TEMP\nombokin-deploy.tar.gz" |
  Select-String -Pattern '\.env|node_modules|\.next/|^\./\.git/|public/uploads|^uploads|\.opencode'

# 1b. file wajib ada
tar -tzf "$env:TEMP\nombokin-deploy.tar.gz" |
  Select-String -SimpleMatch './package.json','./package-lock.json','./prisma/schema.prisma'
```

Bukti terakhir di repo ini: ukuran 0.23 MB, 1a kosong, 1b semua `True`.

> Catatan: `tsconfig.tsbuildinfo` ikut terbawa. Harmless (cache incremental), tapi bisa
> ditambahkan ke `--exclude` bila ingin tarball lebih bersih.

## 2. Upload & extract di VPS

```bash
scp "$env:TEMP\nombokin-deploy.tar.gz" root@<VPS>:/tmp/nombokin-deploy.tar.gz
ssh root@<VPS>
cd /var/www/nombokin     # app dir
tar -xzf /tmp/nombokin-deploy.tar.gz -C /var/www/nombokin
```

- `.env` di VPS **tidak** ditimpa (tidak ada di tarball) — pastikan masih ada:
  `ls -l /var/www/nombokin/.env` (harus ada, tidak diubah).
- `public/uploads/` di VPS juga tidak ditimpa; logo/QRIS tenant tetap aman.

## 2b. Sekali saja: variabel baru, backup, dan baseline migrasi

Tambahkan ke `.env` VPS (simpan salinan `APP_ENCRYPTION_KEY`; bila hilang, tenant harus mengisi ulang key Midtrans):

```bash
echo "APP_ENCRYPTION_KEY=$(openssl rand -base64 32)" >> .env
echo "CRON_SECRET=$(openssl rand -hex 24)" >> .env   # bila belum ada
```

Database lama dibuat dengan `db push`, jadi tandai migrasi awal sebagai sudah diterapkan:

```bash
pg_dump "$DATABASE_URL_TANPA_QUERY" > /root/nombokin-$(date +%F).sql
npm install
npx prisma migrate resolve --applied 0_init
```

Crontab (tiap jam; menurunkan paket kedaluwarsa, membersihkan undangan, menandai jatuh tempo) dan backup harian:

```bash
0 * * * * curl -fsS -H "Authorization: Bearer <CRON_SECRET>" http://127.0.0.1:3000/api/cron/subscriptions >> /var/log/nombokin-cron.log 2>&1
30 2 * * * pg_dump "<DATABASE_URL tanpa ?schema>" | gzip > /root/backup/nombokin-$(date +\%F).sql.gz
```

nginx harus meneruskan `Host`, `X-Forwarded-For` (`$proxy_add_x_forwarded_for`), dan `X-Forwarded-Proto`.

Setelah deploy, beri tahu tenant PRO/BISNIS: pembayaran online baru aktif lagi setelah mereka mengisi key Midtrans sendiri.

## 3. Build & restart

```bash
cd /var/www/nombokin
npm install                # JANGAN `npm prune --omit=dev` (butuh @tailwindcss/postcss)
npx prisma migrate deploy  # terapkan migrasi database
npx prisma generate
npm run build
pm2 restart nombokin --update-env
```

- Kalau build gagal aneh setelah perubahan dependency: `npm install && rm -rf .next && npm run build`.

### WAJIB: `NEXT_PUBLIC_APP_URL` harus ada **saat `npm run build`**

Next.js meng-inline semua variabel `NEXT_PUBLIC_*` ke dalam bundle saat build. Nilai yang
dibaca `src/lib/auth.ts:83` saat request datang adalah nilai **saat build**, bukan nilai
runtime pm2. Kalau build dilakukan tanpa `NEXT_PUBLIC_APP_URL=https://domain`, atribut
`Secure` TIDAK akan muncul di cookie, berapa pun `pm2 env` diperbarui setelahnya.

```bash
cd /var/www/nombokin
grep -E '^NEXT_PUBLIC_APP_URL' .env    # harus https://domain, bukan http://localhost
npm install && npm run build           # build membaca .env di app dir
pm2 restart nombokin --update-env
```

Gejalanya: `pm2 env 0` sudah `https://...` tetapi `set-cookie` tetap tanpa `Secure`.
Perbaikan: `npm run build` ulang di app dir VPS (jangan membawa `.next` dari mesin lain).
- Skema diubah lewat migrasi (`prisma migrate deploy`), bukan `db push`; CLI Prisma membaca `DATABASE_URL`
  dari `.env` (bukan `.env.local`).

## 4. Verifikasi produksi (isi laporan, jangan hanya "OK")

```bash
pm2 env 0 | grep -E 'NODE_ENV|NEXT_PUBLIC_APP_URL|MIDTRANS_IS_PRODUCTION'
#   NODE_ENV harus production
#   NEXT_PUBLIC_APP_URL harus https://...  (mengatur flag Secure pada cookie auth, src/lib/auth.ts:83)
#   MIDTRANS_IS_PRODUCTION harus true

curl -sI http://127.0.0.1:3000/login | grep -iE 'strict-transport|content-security-policy'
#   HSTS: max-age=31536000; includeSubDomains
#   CSP:  header ada (lihat next.config.ts)

curl -si -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  --data-binary '{"email":"<akun-uji>","password":"<sandi-uji>"}' | grep -i set-cookie
#   Setoriko: nombokin_access; ...; Secure; HttpOnly; SameSite=Lax   ← wajib ada `Secure`
#   Setoriko: nombokin_refresh; ...; Secure; HttpOnly; Path=/api/auth

curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/login   # 200 lewat nginx
```

Kriteria lulus:

| Cek | Nilai yang diharapkan |
|---|---|
| `NODE_ENV` di pm2 | `production` |
| `set-cookie` | ada atribut `Secure` (butuh `NEXT_PUBLIC_APP_URL` berawalan `https` **saat build**) |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `Content-Security-Policy` | ada, tanpa `unsafe-eval` (hanya produksi) |
| `/login` via HTTPS | 200 |
| `GET /api/cron/subscriptions` tanpa bearer | 401 (bukan 503) → artinya `CRON_SECRET` terpasang |

## 5. Sesudah restart

- [ ] Buka app di browser: login, dashboard, buat invoice, unduh PDF.
- [ ] Cek satu invoice pembayaran Midtrans (link `?redirect=` internalsederhana, tidak boleh
      mendarat ke domain luar).
- [ ] KalauCSP dicurigai merusak Snap: cek console browser di halaman Pengaturan → Langganan saat
      pressed "Tingkatkan" (snap.js dimuat dari `app.midtrans.com`).
- [ ] `pm2 logs nombokin --lines 50` — tidak ada error boot.

## 6. Rollback

```bash
cd /var/www/nombokin
tar -xzf /tmp/nombokin-<sebelumnya>.tar.gz -C /var/www/nombokin
npm run build && pm2 restart nombokin --update-env
```

Simpan tarball versi sebelumnya di VPS (`/tmp/nombokin-$(date +%F-%H%M).tar.gz`) sebelum extract
yang baru. `.env` dan `public/uploads` tidak pernah ikut tarball, jadi rollback tidak
menghapus data.