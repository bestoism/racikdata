# 5. Kontrak data

Kontrak adalah janji tentang bentuk data. Contoh lengkap ada di `kontrak/contoh-kontrak.json`.

## Aturan V1
| Aturan | Arti |
|---|---|
| `tipe` | teks, kategori, bilangan_bulat, desimal, tanggal, boolean |
| `wajib` | Kolom harus ada dan tidak kosong |
| `unik` | Tidak boleh ada nilai kembar |
| `min`, `maks` | Batas angka, nilai batas ikut sah |
| `nilai_sah` | Daftar nilai yang diterima, peka huruf besar kecil |
| `pola` | Regex yang harus cocok seluruhnya |
| `data_pribadi` | Kolom disamarkan di pratinjau, laporan, dan log |
| `tingkat` | `tolak` menghentikan alur, `peringatan` hanya memberi tahu |
| `tabel.min_baris` | Jumlah baris minimal |

## Status
`draf` ke `aktif` ke `usang`. Hanya satu versi aktif untuk setiap nama. Kontrak aktif tidak bisa diedit, database juga menolaknya.

## Nomor versi
- **Mayor** jika data yang dulu lolos bisa ditolak: kolom dihapus, tipe berubah, batas dipersempit, nilai sah dikurangi.
- **Minor** jika aturan dilonggarkan atau kolom opsional ditambahkan.

Logikanya ada di `bandingkan_kontrak`. Pengguna boleh menaikkan versi lebih tinggi dari usulan, tidak boleh lebih rendah.

## Kapan diperiksa
1. Saat data baru masuk ke proyek yang punya kontrak aktif.
2. Setelah resep pembersihan dijalankan.
3. Sebelum training.
4. Sebelum prediksi, tanpa kolom target.
5. Lewat API.

## Hati-hati
- Usulan dibuat dari satu contoh data. Kategori baru yang sah akan ditolak jika daftar nilai tidak ditinjau. Tampilkan peringatan ini saat pengguna mengaktifkan kontrak.
- Kolom yang tidak ada di kontrak hanya memberi peringatan.
- Pola regex dari pengguna bisa sangat lambat. Di browser, batasi panjang pola dan sediakan tombol batal. Di API, tolak pola lebih dari 200 karakter dan jalankan pemeriksaan di proses terpisah dengan batas 10 detik.

## Ekspor ODCS
`ke_odcs` menghasilkan bentuk Open Data Contract Standard v3.1.0. `nilai_sah` ditulis sebagai aturan kualitas berupa teks. Tingkat `tolak` dan `peringatan` belum ikut diekspor, jadi tulis batasan ini di layar unduh.
