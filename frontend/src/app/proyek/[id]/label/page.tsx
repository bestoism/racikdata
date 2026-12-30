import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanPeriksaLabel() {
  return (
    <KeadaanKosong
      judulLayar="Periksa label"
      deskripsiLayar="Tinjau baris yang labelnya tampak tidak sejalan dengan pola datanya. Hasil mesin berupa dugaan untuk kamu putuskan."
      judulKosong="Belum ada daftar tinjauan label"
      penjelasanKosong="Pemeriksa label membantu menemukan baris yang mungkin salah catat. Keputusan ubah, biarkan, atau buang akan selalu disimpan sebagai versi data baru."
      langkahBerikutnya="Siapkan data dan pilih target klasifikasi terlebih dahulu sebelum menjalankan pemeriksaan label."
      labelAksiTertunda="Simpan keputusan"
      aksiSekunder={{ label: "Ke halaman Latih model", href: "/proyek/awal/model" }}
    />
  );
}
