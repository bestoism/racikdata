# 3. Desain

Referensi suasana: https://dribbble.com/shots/27517354-Crypto-Referral-Program. Yang diambil hanya arah umumnya: gelap, satu aksen lime, sidebar tenang, panel padat. Jangan menyalin logo, ilustrasi 3D, teks, atau susunan persisnya.

Acuan pasti adalah `prototipe/index.html`.

## Warna
| Nama | Nilai | Untuk |
|---|---|---|
| dasar | `#080908` | Latar terluar dan sidebar |
| bidang | `#101110` | Area kerja |
| panel | `#171917` | Panel |
| naik | `#202320` | Input dan isi panel |
| garis | `#2b2f2a` | Garis pemisah |
| teks | `#f1f3ec` | Teks utama |
| redup | `#a4aa9c` | Teks pendukung |
| lime | `#d9f938` | Satu aksi utama per layar dan pemenang |
| seri1, seri2 | `#7f9720`, `#9b7fea` | Grafik |
| baik, awas, buruk | `#4cc47f`, `#f0b13c`, `#ff7466` | Status saja, selalu dengan teks |

Teks di atas lime memakai `#12150a`.

## Huruf dan bentuk
- Hanken Grotesk lewat `next/font`. Angka memakai `tabular-nums`.
- Judul layar 28 px, judul panel 15 px, isi 14 px, terkecil 12 px.
- Sudut: area kerja 22 px, panel 18 px, isi panel 12 px, tombol 8 px.
- Jarak antarpanel 12 px. Isi panel 18 px.

## Elemen khas: pita kolom
Setiap kolom CSV digambar sebagai lajur tegak. Baris yang melanggar kontrak menjadi potongan merah. Pita dipakai di Beranda dan Kontrak. Harus ada daftar teks di bawahnya, karena warna saja tidak cukup.

## Layar
| Layar | Alamat | Aksi utama |
|---|---|---|
| Masuk | `/masuk` | Masuk dengan GitHub |
| Daftar proyek | `/proyek` | Buat proyek |
| Beranda proyek | `/proyek/[id]` | Lanjut ke langkah berikutnya |
| Data | `/proyek/[id]/data` | Unggah CSV |
| Kontrak | `/proyek/[id]/kontrak` | Periksa data baru |
| Bersihkan | `/proyek/[id]/bersihkan` | Terapkan resep |
| Jelajahi | `/proyek/[id]/jelajahi` | Unduh grafik |
| Tanya data | `/proyek/[id]/tanya` | Jalankan query |
| Latih model | `/proyek/[id]/model` | Mulai latih |
| Periksa label | `/proyek/[id]/label` | Simpan keputusan |
| Klaster | `/proyek/[id]/klaster` | Kelompokkan |
| Prediksi | `/proyek/[id]/prediksi` | Unggah data baru |
| Unduh | `/proyek/[id]/unduh` | Unduh |
| Kunci API | `/kunci-api` | Buat kunci |
| Pengaturan | `/pengaturan` | |

Setiap layar wajib punya keadaan: memuat, kosong, gagal, berhasil. Layar kosong menjelaskan langkah berikutnya.

## Tulisan
- Kalimat pendek dan kata sehari-hari: "Periksa data", bukan "Eksekusi validasi".
- Pesan gagal menyebut masalah dan cara memperbaiki.
- Istilah teknis diberi penjelasan singkat saat pertama muncul.

## Akses
Bisa dipakai dengan keyboard, fokus terlihat, kontras teks minimal 4,5:1, berfungsi di lebar 390 px, dan menghormati pengurangan gerak.
