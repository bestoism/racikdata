# 2. Daftar fitur lengkap

Versi: **V1** wajib untuk rilis pertama, **V2** untuk versi yang dipamerkan, **V3** pengembangan. Kolom "Mesin" menunjukkan apakah logikanya sudah ada di folder `mesin/`.

## A. Akun dan proyek
| ID | Fitur | Versi | Selesai jika |
|---|---|---|---|
| A1 | Masuk dengan GitHub dan Google | V1 | Pengguna kembali ke halaman yang tadi dibuka |
| A2 | Mode coba tanpa akun dengan data contoh | V1 | Semua fitur jalan, tidak ada yang disimpan ke cloud |
| A3 | Buat, ubah, hapus proyek | V1 | Hapus meminta konfirmasi dan menghapus isinya |
| A4 | Unduh semua data dan hapus akun | V1 | Tabel dan file milik pengguna ikut terhapus |
| A5 | Bagikan laporan lewat link baca saja | V3 | Link bisa dicabut dan tidak memuat baris data |

## B. Data
| ID | Fitur | Versi | Mesin | Selesai jika |
|---|---|---|---|---|
| B1 | Unggah CSV: koma, titik koma, tab, desimal koma | V1 | Ada | Ada pratinjau sebelum disimpan |
| B2 | Input tabel manual | V1 | | Tambah, ubah, tempel dari Excel |
| B3 | Profil data: tipe, kosong, unik, duplikat, pencilan | V1 | Ada | Tipe bisa dikoreksi pengguna |
| B4 | Versi data | V1 | | Setiap perubahan membuat versi, data asli tetap |
| B5 | Simpan file di browser, cloud opsional | V1 | | Status lokasi file selalu terlihat |
| B6 | Gabung dua tabel | V2 | | Tampil jumlah baris cocok dan tidak cocok |
| B7 | Unggah Excel | V3 | | Pengguna memilih sheet |

## C. Kontrak data
| ID | Fitur | Versi | Mesin | Selesai jika |
|---|---|---|---|---|
| C1 | Usulkan kontrak dari data contoh | V1 | Ada | Usulan berstatus draf sampai ditinjau |
| C2 | Editor aturan: tipe, wajib, unik, min, maks, nilai sah, pola | V1 | Ada | Salah isi menampilkan pesan di kolomnya |
| C3 | Tingkat pelanggaran: tolak atau peringatan | V1 | Ada | Tolak benar-benar menghentikan alur |
| C4 | Periksa data dengan nomor baris | V1 | Ada | Nomor baris sama dengan di file CSV |
| C5 | Riwayat pemeriksaan | V1 | | Bisa disaring menurut status |
| C6 | Versi otomatis dan daftar perubahan | V1 | Ada | Perubahan merusak menaikkan versi mayor |
| C7 | Ekspor ODCS v3.1.0 | V1 | Ada | Lolos skema resmi |
| C8 | Tanda data pribadi | V1 | Ada | Kolom disamarkan di pratinjau dan laporan |
| C9 | Unduh baris lolos dan baris bermasalah | V2 | | Jumlah keduanya sama dengan total |
| C10 | API pemeriksaan dengan kunci | V2 | Ada | Skrip luar mendapat status dan baris |
| C11 | Impor ODCS | V3 | | Aturan yang tidak didukung dilaporkan |
| C12 | Unik gabungan dan aturan antarkolom | V3 | | Contoh: tanggal selesai setelah tanggal mulai |

## D. Pembersihan
| ID | Fitur | Versi | Selesai jika |
|---|---|---|---|
| D1 | Saran pembersihan dengan alasan | V1 | Tidak ada saran yang jalan tanpa persetujuan |
| D2 | Rapikan spasi, ubah tipe, format tanggal | V1 | Nilai yang gagal diubah dihitung dan ditampilkan |
| D3 | Tangani kosong: hapus baris, nilai tetap, biarkan ke model | V1 | Isi dengan median atau modus terjadi di Pipeline, bukan di sini |
| D4 | Hapus duplikat | V1 | Baris yang dihapus bisa dilihat |
| D5 | Seragamkan kategori mirip | V1 | "Jatim" dan "Jawa Timur" digabung setelah disetujui |
| D6 | Resep dengan urungkan | V1 | Hasil sama jika resep dijalankan ulang |
| D7 | Pakai resep untuk file baru | V2 | Perbedaan kolom dilaporkan |
| D8 | Kolom rumus, filter, pivot | V2 | Rumus salah tidak merusak data |

## E. Jelajah dan statistik
| ID | Fitur | Versi | Selesai jika |
|---|---|---|---|
| E1 | Grafik otomatis menurut tipe kolom | V1 | Ada judul, satuan, dan tabel angka |
| E2 | Hubungan fitur dengan target | V1 | Tertulis bahwa hubungan bukan sebab akibat |
| E3 | Korelasi angka | V1 | Pasangan sangat tinggi ditandai |
| E4 | Uji statistik terpandu: t-test, Mann-Whitney, ANOVA, Kruskal, chi-square | V2 | Asumsi, ukuran efek, dan koreksi uji berulang tampil |
| E5 | Tanya data: AI menulis SQL, DuckDB menjalankan | V2 | SQL terlihat, bisa diedit, hanya baca |
| E6 | Papan ringkasan yang bisa disusun | V3 | Diekspor sebagai HTML |

## F. Model
| ID | Fitur | Versi | Mesin | Selesai jika |
|---|---|---|---|---|
| F1 | Pilih target, fitur, klasifikasi atau regresi | V1 | Ada | Tugas disarankan dari tipe target |
| F2 | Cek kebocoran, ID, dan duplikat | V1 | Ada | `alasan_berhenti` di data contoh tertangkap |
| F3 | Split acak, terjaga proporsi, grup, waktu, porsi 10 sampai 50 persen | V1 | Ada | Grup tidak pernah terpecah |
| F4 | Validasi silang 2 sampai 10 lipatan | V1 | Ada | Rata-rata dan simpangan tampil |
| F5 | 6 algoritma klasifikasi dan 7 regresi, plus tebakan dasar | V1 | Ada | Tebakan dasar selalu ikut |
| F6 | Peringkat, skor uji, confusion matrix, pengaruh fitur | V1 | Ada | Skor uji hanya untuk pemenang |
| F7 | Progres dan batalkan training | V1 | Sebagian | Batal menghentikan worker dalam 1 detik |
| F8 | Riwayat dan bandingkan eksperimen | V1 | | Versi data, kontrak, dan mesin tercatat |
| F9 | XGBoost dan LightGBM | V2 | | Dimuat hanya saat dipilih |
| F10 | Tuning otomatis dengan anggaran percobaan | V2 | | Tuning hanya memakai data latih |
| F11 | Kelas timpang: bobot kelas dan ambang keputusan | V2 | | Ambang dipilih dari data latih, bukan data uji |
| F12 | Contoh tebakan paling salah | V2 | | Kolom pribadi disamarkan |
| F13 | Kolom teks Indonesia dengan TF-IDF | V2 | | Vocabulary hanya dari data latih |
| F14 | Peramalan deret waktu | V3 | | Dibanding tebakan nilai terakhir |

## G. Label dan klaster
| ID | Fitur | Versi | Mesin | Selesai jika |
|---|---|---|---|---|
| G1 | Pemeriksa label dengan Confident Learning | V2 | Ada | Hasil disebut dugaan, bukan kesalahan |
| G2 | Tinjau: ubah, biarkan, buang | V2 | | Keputusan membuat versi data baru |
| G3 | Bandingkan model sebelum dan sesudah pada data uji yang sama | V2 | | Label uji tidak ikut diubah diam-diam |
| G4 | K-Means, GMM, Hierarki, DBSCAN | V2 | Ada | Silhouette dan jumlah derau tampil |
| G5 | Profil tiap klaster dan peta PCA 2D | V2 | | Porsi variasi PCA tampil |

## H. Prediksi dan ekspor
| ID | Fitur | Versi | Mesin | Selesai jika |
|---|---|---|---|---|
| H1 | Prediksi satu baris lewat form | V1 | Ada | Form dibuat dari kontrak |
| H2 | Prediksi CSV massal | V1 | Ada | Kontrak diperiksa dulu tanpa kolom target |
| H3 | Unduh CSV yang aman dibuka di Excel | V1 | Ada | Formula tidak dieksekusi |
| H4 | Unduh model joblib dan daftar versi library | V1 | Ada | Bisa dibuka di Python desktop |
| H5 | Unduh notebook dan folder mesin | V1 | Ada | Berjalan dari awal sampai akhir |
| H6 | Kartu model dan laporan HTML | V1 | | Memuat batasan dan asal data |
| H7 | Cek pergeseran data baru | V3 | | Beda sebaran tiap fitur tampil |

## I. Asisten
| ID | Fitur | Versi | Selesai jika |
|---|---|---|---|
| I1 | Penjelasan hasil berbasis aturan, tanpa LLM | V1 | Berfungsi saat kuota AI habis |
| I2 | Autopilot: usulan rencana lengkap yang harus disetujui | V2 | Setiap usulan punya alasan dan bisa diubah |
| I3 | Asisten LLM dengan batas harian | V2 | Default mati, hanya mengirim metadata yang ditampilkan |

## Jumlah
V1 adalah aplikasi utuh. V2 adalah versi yang layak masuk LinkedIn. Jangan mulai V3 sebelum V2 dipakai minimal 10 orang.
