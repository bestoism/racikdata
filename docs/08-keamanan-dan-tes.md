# 8. Keamanan dan tes

## Ancaman utama
| Risiko | Pencegahan |
|---|---|
| Pengguna A melihat data B | RLS, foreign key dengan `user_id`, tes dua pengguna |
| Kunci rahasia bocor ke browser | Hanya di Render, cek hasil build dari teks `sb_secret_` |
| Data pribadi masuk log atau AI | Kirim metadata saja, samarkan kolom, jangan catat isi permintaan |
| Formula berbahaya di CSV | `csv_aman` untuk semua ekspor |
| Model berbahaya | Tidak menerima unggahan model, beri peringatan saat mengunduh |
| Nama kolom berisi HTML | React escape, jangan pakai `dangerouslySetInnerHTML` |
| Kuota AI dihabiskan | Batas per pengguna dan total |
| File raksasa membuat tab macet | Tolak lebih dari 10 MB sebelum dibaca |

## Header web
Pasang Content Security Policy. Izinkan hanya domain sendiri, Supabase, Render, dan `cdn.jsdelivr.net`. Pyodide butuh `wasm-unsafe-eval`.

## Tes wajib
1. **Mesin:** `python -m pytest mesin/tests`.
2. **Browser:** Playwright menjalankan data contoh dari unggah sampai unduh. Skor harus sama dengan `docs/06-mesin.md`.
3. **RLS:** dua akun uji. A tidak bisa membaca, mengubah, atau menempelkan data ke proyek B.
4. **Backend:** kunci salah, kunci dicabut, kontrak milik orang lain, file terlalu besar, kuota habis.
5. **Gagal:** Pyodide gagal diunduh, IndexedDB penuh, backend tidur, asisten mati. Alur utama tetap berjalan atau menjelaskan solusinya.
6. **Layar:** 390 px, keyboard saja, dan pembaca layar untuk alur utama.

## Sebelum rilis
- [ ] Semua tes lulus dan hasil build diperiksa
- [ ] Halaman Privasi menjelaskan data apa yang tinggal di browser dan apa yang tersimpan
- [ ] Hapus akun dicoba dengan akun uji
- [ ] Sepuluh orang mencoba, tiga masalah terbesar diperbaiki
