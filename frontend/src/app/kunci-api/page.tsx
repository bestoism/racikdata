import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanKunciApi() {
  return (
    <KeadaanKosong
      judulLayar="Kunci API"
      deskripsiLayar="Periksa data baru dari skrip atau alur otomatis sebelum data masuk ke sistemmu."
      judulKosong="Belum ada kunci API"
      penjelasanKosong="Kunci API hanya tampil satu kali saat dibuat dan dapat dicabut kapan saja. Pemeriksaan lewat API mengembalikan status lolos, peringatan, atau ditolak beserta nomor barisnya."
      langkahBerikutnya="Pembuatan kunci API akan aktif setelah autentikasi akun dan backend API tersedia pada tahap berikutnya."
      labelAksiTertunda="Buat kunci"
    />
  );
}
