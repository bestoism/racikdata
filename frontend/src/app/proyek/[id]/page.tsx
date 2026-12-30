import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanBerandaProyek() {
  return (
    <KeadaanKosong
      judulLayar="Beranda proyek"
      deskripsiLayar="Ringkasan alur kerja dari data masuk, kontrak, pembersihan, model, sampai prediksi."
      judulKosong="Proyek ini belum punya data"
      penjelasanKosong="Belum ada berkas data, kontrak aktif, atau hasil pelatihan model yang tercatat. Ringkasan baru muncul setelah kamu menambahkan data pertama."
      langkahBerikutnya="Mulai dari halaman Data untuk mengunggah berkas CSV atau mengetik tabel secara manual saat fitur pengolahan data sudah aktif."
      aksiUtama={{ label: "Lanjut ke Data", href: "/proyek/awal/data" }}
      aksiSekunder={{ label: "Daftar proyek", href: "/proyek" }}
    />
  );
}
