import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanTanyaData() {
  return (
    <KeadaanKosong
      judulLayar="Tanya data"
      deskripsiLayar="Tulis atau tinjau query SQL baca saja lalu jalankan langsung di browser."
      judulKosong="Belum ada tabel yang bisa ditanyakan"
      penjelasanKosong="Query dijalankan secara lokal di browser. Jika asisten diaktifkan nanti, hanya nama dan tipe kolom yang dikirim, bukan isi baris data."
      langkahBerikutnya="Unggah data di halaman Data terlebih dahulu. Fitur query interaktif akan aktif pada tahap pengembangan berikutnya."
      labelAksiTertunda="Jalankan query"
      aksiSekunder={{ label: "Ke halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
