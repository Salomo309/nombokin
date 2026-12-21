import { LegalPage } from "@/components/shared/LegalPage";

export const metadata = { title: "Syarat Layanan — Nombokin" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Syarat Layanan"
      sections={[
        ["Layanan", "Nombokin adalah alat untuk membuat invoice dan penawaran serta mencatat pembayarannya."],
        ["Akun", "Anda bertanggung jawab menjaga kerahasiaan akun dan atas aktivitas di dalamnya."],
        ["Langganan", "Paket berbayar aktif selama periode yang dibayar dan tidak diperpanjang otomatis. Setelah berakhir, akun kembali ke paket Gratis."],
        ["Pembayaran klien", "Pembayaran online masuk ke akun Midtrans milik Anda. Nombokin tidak menampung dana dan bukan pihak dalam transaksi Anda dengan klien."],
        ["Penggunaan terlarang", "Dilarang memakai layanan untuk penipuan, tagihan palsu, spam, atau kegiatan yang melanggar hukum."],
        ["Batasan tanggung jawab", "Layanan disediakan sebagaimana adanya. Selalu verifikasi mutasi rekening atau dashboard Midtrans sebelum menganggap tagihan lunas."],
      ]}
    />
  );
}
