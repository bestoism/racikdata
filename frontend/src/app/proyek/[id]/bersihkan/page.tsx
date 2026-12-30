import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanBersihkan() {
  return (
    <KeadaanKosong
      judulLayar="Bersihkan"
      deskripsiLayar="Catat setiap langkah pembersihan sebagai resep yang bisa dibatalkan atau dipakai ulang untuk berkas berikutnya."
      judulKosong="Belum ada resep pembersihan"
      penjelasanKosong="Data asli tidak pernah diubah. Setiap langkah seperti merapikan spasi, mengubah tipe, atau menghapus baris kembar akan membuat versi data baru."
      langkahBerikutnya="Unggah data di halaman Data terlebih dahulu untuk melihat saran pembersihan yang sesuai."
      labelAksiTertunda="Terapkan resep"
      aksiSekunder={{ label: "Ke halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
