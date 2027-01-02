import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanUtama() {
  return (
    <KeadaanKosong
      judulLayar="Mulai kerja data"
      deskripsiLayar="Jaga bentuk data dengan kontrak sebelum melatih model atau membuat prediksi."
      judulKosong="Belum ada proyek yang dibuka"
      penjelasanKosong="Ruang kerja ini masih kosong. Kamu bisa langsung mencoba dengan data contoh di browser tanpa masuk akun, atau mengunggah berkas CSV sendiri."
      langkahBerikutnya="Klik Coba dengan data contoh untuk memuat data pelanggan sintetis di browser ini, atau buka halaman Data untuk mengunggah berkas CSV dan mengetik tabel manual."
      aksiUtama={{
        label: "Coba dengan data contoh",
        href: "/proyek/awal/data?contoh=1",
      }}
      aksiSekunder={{ label: "Buka halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
