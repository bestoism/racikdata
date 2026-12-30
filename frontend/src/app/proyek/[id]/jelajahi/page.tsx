import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanJelajahi() {
  return (
    <KeadaanKosong
      judulLayar="Jelajahi"
      deskripsiLayar="Lihat bentuk sebaran tiap kolom, korelasi angka, dan hubungannya dengan target."
      judulKosong="Belum ada data untuk dijelajahi"
      penjelasanKosong="Grafik otomatis, ringkasan angka, dan korelasi akan dihitung di browser setelah berkas data tersedia."
      langkahBerikutnya="Tambahkan data di halaman Data terlebih dahulu untuk mulai melihat sebaran dan ringkasan kolom."
      labelAksiTertunda="Unduh grafik"
      aksiSekunder={{ label: "Ke halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
