import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanData() {
  return (
    <KeadaanKosong
      judulLayar="Data"
      deskripsiLayar="Unggah berkas CSV atau ketik tabel langsung. Berkas diolah di browser dan tidak dikirim ke server kecuali kamu memilih menyimpannya."
      judulKosong="Belum ada berkas data"
      penjelasanKosong="Tambahkan data tabel untuk melihat pratinjau isi, tipe tiap kolom, nilai kosong, dan baris kembar."
      langkahBerikutnya="Fitur unggah CSV dan profil data di browser akan dipasang pada tahap berikutnya."
      labelAksiTertunda="Unggah CSV"
    />
  );
}
