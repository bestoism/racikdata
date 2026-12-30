# Aturan kerja RacikData

RacikData adalah web data contract dan otomatisasi kerja data. Baca `docs/` sebelum menulis kode. Jika dokumen dan permintaan bertentangan, tanyakan ke pemilik proyek.

## Struktur
- `frontend/`: Next.js App Router, TypeScript strict, Tailwind.
- `backend/`: FastAPI, ringan, untuk server 512 MB.
- `mesin/`: semua perhitungan data. Satu sumber untuk browser, backend, tes, dan notebook.
- `database/`: migrasi SQL berurutan. Jangan ubah migrasi yang sudah dijalankan, buat file baru.

## Aturan yang tidak boleh dilanggar
1. Training, profil, dan prediksi berjalan di Web Worker dengan Pyodide 314.0.8. Backend tidak pernah mengimpor scikit-learn.
2. Angka selalu berasal dari `mesin/`. LLM tidak boleh menghitung atau mengarang angka.
3. Praproses hanya belajar dari data latih, di dalam Pipeline. Data uji dinilai satu kali, setelah pemenang dipilih.
4. Data yang berstatus `ditolak` tidak boleh dilatih atau diprediksi.
5. Isi baris data tidak dikirim ke LLM, log, atau analitik. Nama kolom pun hanya dikirim jika pengguna mengaktifkan asisten.
6. File CSV tidak diunggah ke cloud kecuali pengguna memilih menyimpannya.
7. Kunci rahasia Supabase dan LLM hanya ada di backend. Variabel `NEXT_PUBLIC_` tidak boleh berisi rahasia.
8. Setiap tabel baru wajib punya `user_id`, RLS, dan tes dengan dua pengguna.
9. Jangan menerima unggahan pickle atau joblib.
10. Jangan membuat angka, testimoni, atau status palsu di tampilan. Kalau kosong, tampilkan ajakan untuk mulai.

## Cara bekerja
- Kerjakan hanya tahap yang diminta. Tulis rencana singkat, tunggu persetujuan, lalu kerjakan.
- Tambah tes untuk setiap perilaku baru. Perbaiki penyebabnya, jangan melonggarkan tes.
- Sebelum bilang selesai, jalankan pemeriksaan di bawah dan laporkan hasil aslinya.
- Perubahan pada `mesin/` wajib lulus tes desktop dan tes browser.
- Teks antarmuka memakai bahasa Indonesia sederhana. Jangan pakai em dash atau en dash.
- Jangan membuat commit, push, atau deploy tanpa diminta.

## Pemeriksaan
```
python -m pytest mesin/tests backend/tests
cd frontend && npm run lint && npx tsc --noEmit && npm run build && npx playwright test
```
