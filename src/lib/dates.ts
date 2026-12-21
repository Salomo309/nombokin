// Semua "hari ini" dihitung dalam WIB. Tanggal dokumen disimpan sebagai 00:00 UTC.
const TZ = "Asia/Jakarta";

export function dateInJakarta(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Batas jatuh tempo: dueDate < nilai ini berarti sudah lewat.
export function todayAsStoredDate(now: Date = new Date()): Date {
  return new Date(`${dateInJakarta(now)}T00:00:00Z`);
}

// Awal bulan berjalan menurut WIB (untuk timestamp seperti createdAt / paidAt).
export function startOfMonthJakarta(now: Date = new Date()): Date {
  return new Date(`${dateInJakarta(now).slice(0, 7)}-01T00:00:00+07:00`);
}
