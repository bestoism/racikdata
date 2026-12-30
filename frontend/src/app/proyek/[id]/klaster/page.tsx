import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanKlaster() {
  return (
    <KeadaanKosong
      judulLayar="Klaster"
      deskripsiLayar="Kelompokkan baris yang mirip tanpa kolom target dan bandingkan skor pemisahan tiap jumlah kelompok."
      judulKosong="Belum ada pengelompokan"
      penjelasanKosong="Setelah data siap, kamu bisa membandingkan beberapa algoritma klaster di browser dan memeriksa apakah pola kelompok benar-benar kuat."
      langkahBerikutnya="Tambahkan data di halaman Data terlebih dahulu untuk memilih fitur yang ingin dikelompokkan."
      labelAksiTertunda="Kelompokkan"
      aksiSekunder={{ label: "Ke halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
