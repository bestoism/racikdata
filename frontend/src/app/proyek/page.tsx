import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanDaftarProyek() {
  return (
    <KeadaanKosong
      judulLayar="Daftar proyek"
      deskripsiLayar="Kumpulkan data, kontrak, dan percobaan model untuk setiap pekerjaan di satu tempat."
      judulKosong="Belum ada proyek"
      penjelasanKosong="Kamu belum membuat proyek. Setiap proyek akan menyimpan versi data, aturan kontrak, resep pembersihan, dan catatan percobaan model secara terpisah."
      langkahBerikutnya="Pembuatan dan penyimpanan proyek akan tersedia setelah tahap akun dan database aktif. Sementara ini kamu bisa meninjau kerangka ruang kerja."
      labelAksiTertunda="Buat proyek"
      aksiSekunder={{ label: "Buka ruang kerja awal", href: "/proyek/awal" }}
    />
  );
}
