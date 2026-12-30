# 6. Mesin data

| File | Fungsi utama |
|---|---|
| `data.py` | `baca_csv`, `tebak_tipe`, `profil` |
| `kontrak.py` | `usulkan_kontrak`, `periksa_kontrak`, `bandingkan_kontrak`, `ke_odcs` |
| `model.py` | `cek_kebocoran`, `latih`, `prediksi`, `periksa_label`, `klaster` |
| `ekspor.py` | `csv_aman`, `notebook` |

`data.py`, `kontrak.py` hanya butuh pandas, sehingga aman dipakai backend. `model.py` hanya untuk browser dan desktop.

## Aturan penilaian
1. Buang baris yang targetnya kosong dan laporkan jumlahnya.
2. Pisahkan data uji lebih dulu.
3. Validasi silang di data latih membandingkan algoritma dengan tebakan dasar.
4. Latih ulang pemenang dengan seluruh data latih.
5. Nilai data uji satu kali.

Metrik utama: F1 makro untuk klasifikasi, MAE untuk regresi. Jika pengguna berulang kali mengubah pengaturan setelah melihat skor uji, tampilkan peringatan bahwa skor itu tidak lagi netral.

## Keterbatasan yang harus ditulis di aplikasi
- Pemeriksa label memberi dugaan. Di data contoh, 14 dari 40 temuan teratas memang label yang sengaja dibalik. Sisanya bukan.
- Cek kebocoran memeriksa satu kolom pada satu waktu. Kebocoran dari gabungan kolom bisa lolos.
- Tanggal belum menjadi fitur. Keluarkan kolom tanggal, atau pecah lebih dulu lewat resep.
- Kolom teks panjang diperlakukan sebagai kategori sampai fitur F13 selesai.
- Klaster dari data yang semuanya kategori kurang cocok dengan jarak Euclidean.
- Naive Bayes, KNN, SVM, dan SVR melambat pada data besar. Beri peringatan di atas 10.000 baris.

## Hasil acuan data contoh
Dengan `id_pelanggan`, `tanggal_daftar`, dan `alasan_berhenti` dikeluarkan: pemenang Logistic Regression, F1 makro validasi 0,814, F1 makro uji 0,828, tebakan dasar 0,346. Jika `alasan_berhenti` ikut, F1 menjadi 1,000 karena bocor. Pakai angka ini sebagai tes regresi, dengan toleransi 0,01.
