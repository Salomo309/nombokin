import { LegalPage } from "@/components/shared/LegalPage";

export const metadata = { title: "Kebijakan Privasi — Nombokin" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Kebijakan Privasi"
      sections={[
        ["Data yang kami simpan", "Data akun (nama, email), data bisnis, data pelanggan yang Anda masukkan, dokumen tagihan, dan catatan pembayaran. Password disimpan dalam bentuk hash."],
        ["Penggunaan data", "Data dipakai untuk menjalankan layanan: membuat dokumen, mengirim email terkait akun dan tagihan, serta memproses pembayaran."],
        ["Pihak ketiga", "Pembayaran diproses oleh Midtrans dan email dikirim melalui Resend. Masuk dengan Google memakai nama dan email dari akun Google Anda. Kami tidak menjual data."],
        ["Data pelanggan Anda", "Anda bertanggung jawab memiliki dasar yang sah untuk memasukkan data pelanggan. Siapa pun yang memegang tautan publik invoice dapat melihat isinya."],
        ["Hak Anda", "Anda dapat meminta akses, perbaikan, atau penghapusan data sesuai UU Pelindungan Data Pribadi dengan menghubungi pengelola Nombokin."],
        ["Cookie", "Kami hanya memakai cookie yang diperlukan untuk menjaga sesi masuk."],
      ]}
    />
  );
}
