export interface SnapItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

// Midtrans menolak transaksi bila jumlah item_details berbeda dari gross_amount.
// Tiap baris dikirim sebagai 1 x total baris (qty boleh desimal), lalu diskon/PPN/
// pembulatan dijadikan satu baris penyesuaian.
export function buildSnapItems(
  lines: Array<{ id: string; description: string; qty: number; total: number }>,
  grossAmount: number
): SnapItem[] {
  const items: SnapItem[] = lines.map((l) => ({
    id: l.id,
    name: (l.qty === 1 ? l.description : `${l.qty}x ${l.description}`).slice(0, 50),
    price: Math.round(l.total),
    quantity: 1,
  }));
  const diff = Math.round(grossAmount) - items.reduce((sum, i) => sum + i.price, 0);
  if (diff !== 0) {
    items.push({ id: "ADJ", name: diff > 0 ? "Pajak & pembulatan" : "Diskon", price: diff, quantity: 1 });
  }
  return items;
}
