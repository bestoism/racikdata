import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanLatihModel() {
  return (
    <KeadaanKosong
      judulLayar="Latih model"
      deskripsiLayar="Pilih target, pembagian data, dan algoritma. Data uji disimpan terpisah dan hanya dinilai sekali untuk pemenang."
      judulKosong="Belum ada model yang dilatih"
      penjelasanKosong="Pelatihan berjalan di Web Worker browser. Sebelum melatih, mesin akan memeriksa kontrak data dan mendeteksi kolom yang membocorkan target."
      langkahBerikutnya="Siapkan data yang lolos kontrak terlebih dahulu. Mesin pelatihan di browser akan dipasang pada tahap berikutnya."
      labelAksiTertunda="Mulai latih"
      aksiSekunder={{ label: "Ke halaman Kontrak data", href: "/proyek/awal/kontrak" }}
    />
  );
}
