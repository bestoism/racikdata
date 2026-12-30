import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanKontrak() {
  return (
    <KeadaanKosong
      judulLayar="Kontrak data"
      deskripsiLayar="Aturan tentang bentuk data yang benar. Data yang melanggar aturan tolak tidak bisa dipakai untuk melatih model atau membuat prediksi."
      judulKosong="Belum ada kontrak data"
      penjelasanKosong="Kontrak data membantu menangkap kolom yang hilang, tipe yang salah, nilai di luar batas, atau baris duplikat sebelum merusak analisis."
      langkahBerikutnya="Tambahkan data terlebih dahulu di halaman Data agar mesin bisa mengusulkan draf aturan kontrak untuk kamu tinjau."
      labelAksiTertunda="Periksa data baru"
      aksiSekunder={{ label: "Ke halaman Data", href: "/proyek/awal/data" }}
    />
  );
}
