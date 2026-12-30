import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanPrediksi() {
  return (
    <KeadaanKosong
      judulLayar="Prediksi"
      deskripsiLayar="Data baru diperiksa dulu dengan kontrak yang dipakai saat pelatihan sebelum prediksi dibuat."
      judulKosong="Belum ada model siap pakai"
      penjelasanKosong="Kamu bisa mencoba prediksi satu baris lewat formulir dari kontrak atau mengunggah berkas CSV baru. Data yang berstatus ditolak tidak akan diprediksi."
      langkahBerikutnya="Latih model terlebih dahulu di halaman Latih model setelah data dan kontrak siap."
      labelAksiTertunda="Unggah data baru"
      aksiSekunder={{ label: "Ke halaman Latih model", href: "/proyek/awal/model" }}
    />
  );
}
