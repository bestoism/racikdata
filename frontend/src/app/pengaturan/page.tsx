import { KeadaanKosong } from "@/components/KeadaanKosong";

export default function HalamanPengaturan() {
  return (
    <KeadaanKosong
      judulLayar="Pengaturan"
      deskripsiLayar="Atur preferensi penyimpanan berkas, asisten, dan pengelolaan akun."
      judulKosong="Belum ada akun yang masuk"
      penjelasanKosong="Secara baku, berkas CSV tetap berada di browser dan asisten AI dalam keadaan mati. Pengaturan penyimpanan cloud dan hapus akun akan muncul setelah login tersedia."
      langkahBerikutnya="Pengelolaan akun dan preferensi akan diaktifkan pada tahap autentikasi dan penyimpanan."
      aksiSekunder={{ label: "Kembali ke awal", href: "/" }}
    />
  );
}
