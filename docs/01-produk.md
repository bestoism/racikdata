# 1. Produk

**Kalimat inti:** jaga datanya dulu, baru percaya modelnya.

**Pengguna utama:** mahasiswa, analis pemula, dan tim kecil yang bekerja dengan CSV. Data scientist berpengalaman tetap terbantu oleh kontrak, cek kebocoran, dan ekspor notebook.

## Masalah yang diselesaikan
- File bulan ini berbeda bentuk dari bulan lalu dan baru ketahuan setelah laporan salah.
- Model terlihat hebat karena ada kolom yang membocorkan jawaban.
- Label salah tidak pernah diperiksa.
- Eksperimen tidak bisa diulang karena langkahnya tidak tercatat.

## Pembeda
1. Kontrak data mengikat seluruh alur, dari unggah sampai prediksi.
2. Data diolah di browser, jadi file tidak perlu meninggalkan laptop.
3. Detektor kebocoran dan pemeriksa label tersedia sebelum pengguna percaya skor.
4. Semua klik bisa diekspor menjadi notebook yang berjalan.

## Alur utama
| Langkah | Pengguna | Aplikasi |
|---|---|---|
| 1. Data | Unggah CSV atau ketik tabel | Baca, tebak tipe, buat profil |
| 2. Kontrak | Tinjau usulan aturan, lalu aktifkan | Kunci versi 1.0.0 |
| 3. Bersihkan | Pilih saran | Catat sebagai resep, buat versi data baru |
| 4. Jelajahi | Lihat grafik, uji, dan tanya data | Hitung di browser |
| 5. Model | Pilih target, split, algoritma | Cek kebocoran, latih, bandingkan dengan tebakan dasar |
| 6. Label | Tinjau label janggal | Simpan keputusan sebagai versi data baru |
| 7. Prediksi | Unggah data baru | Periksa kontrak dulu, baru prediksi |
| 8. Unduh | Ambil hasil | CSV, model, notebook, kontrak, laporan |

## Batas produk
- Hanya data tabel, maksimal 10 MB, 50.000 baris, 200 kolom.
- Bukan untuk keputusan medis, kredit, atau hukum tanpa peninjauan ahli.
- Tidak menyimpulkan sebab akibat.
- Tidak melatih deep learning.

## Ukuran keberhasilan
- Pengguna baru sampai ke model pertama tanpa bantuan.
- Minimal 7 dari 10 penguji bisa menjelaskan kenapa data contoh ditolak.
- Tidak ada kebocoran data antarpengguna pada tes otomatis.
