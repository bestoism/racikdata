import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanUtama() {
  return (
    <KeadaanKosong
      judulLayar="Mulai kerja data"
      deskripsiLayar="Jaga bentuk data dengan kontrak sebelum melatih model atau membuat prediksi."
      judulKosong="Belum ada proyek yang dibuka"
      penjelasanKosong="Ruang kerja ini masih kosong. Di sini kamu akan menyiapkan data, menyusun kontrak data, membersihkan tabel, melatih model, dan mengunduh hasilnya langsung dari browser."
      langkahBerikutnya="Buka daftar proyek atau jelajahi kerangka halaman melalui menu di sisi kiri. Fitur unggah data dan penyimpanan akan aktif pada tahap berikutnya."
      aksiUtama={{ label: "Buka daftar proyek", href: "/proyek" }}
      aksiSekunder={{ label: "Lihat halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
