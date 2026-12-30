import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanUnduh() {
  return (
    <KeadaanKosong
      judulLayar="Unduh"
      deskripsiLayar="Bawa keluar data bersih, hasil prediksi, kontrak ODCS, model, notebook, dan laporan HTML."
      judulKosong="Belum ada berkas yang siap diunduh"
      penjelasanKosong="Semua berkas CSV diekspor secara aman untuk dibuka di Excel. Notebook yang diunduh menyertakan langkah kerja agar percobaan bisa diulang."
      langkahBerikutnya="Selesaikan pengolahan data, kontrak, atau pelatihan model untuk menghasilkan berkas yang bisa diunduh."
      labelAksiTertunda="Unduh"
      aksiSekunder={{ label: "Ke beranda proyek", href: "/proyek/awal" }}
    />
  );
}
