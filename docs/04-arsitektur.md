# 4. Arsitektur

```
Browser
  Next.js (tampilan)
  Web Worker: Pyodide + folder mesin/   <- semua perhitungan
  IndexedDB: isi CSV dan model
     |                         |
     | metadata (RLS)          | token pengguna
     v                         v
Supabase                    FastAPI di Render
  Auth, Postgres, Storage     kunci API, API periksa, asisten, hapus akun
                                   |
                                   v
                                Groq (opsional)
```

## Kenapa training di browser
- Server gratis Render hanya 512 MB RAM dan 0,1 CPU, tidak cukup untuk training.
- Hugging Face Docker Space baru sekarang meminta paket berbayar.
- Data pengguna tidak perlu dikirim, dan biaya tidak naik saat pengguna bertambah.

Harganya: pembukaan pertama mengunduh sekitar 39 MB, kecepatan mengikuti perangkat, dan ponsel lama bisa kehabisan memori. Karena itu Pyodide dimuat setelah pengguna membuka data, dengan progres, bukan di halaman depan.

## Pembagian tugas
| Bagian | Mengerjakan | Tidak boleh |
|---|---|---|
| Browser worker | Baca CSV, profil, kontrak, resep, model, prediksi, ekspor | Menyimpan rahasia |
| Supabase langsung dari browser | Simpan proyek, metadata, kontrak, hasil | Dipakai tanpa RLS |
| FastAPI | Hal yang butuh kunci rahasia | Training |

## Kontrak pesan worker
Permintaan: `{ id, aksi, isi }`. Balasan: `{ id, jenis: "progres" | "hasil" | "galat", isi }`.

Aksi V1: `muat`, `baca`, `profil`, `usulkanKontrak`, `periksaKontrak`, `terapkanResep`, `cekKebocoran`, `latih`, `prediksi`, `ekspor`.

- Satu worker, satu pekerjaan pada satu waktu.
- Batal berarti `worker.terminate()`, lalu buat worker baru dan muat ulang data dari IndexedDB.
- `DataTidakSah` ditampilkan apa adanya. Galat lain memakai pesan umum dan kode, tanpa isi data.
- CSV dipindahkan sebagai ArrayBuffer transferable.
- Versi Pyodide dikunci di satu konstanta. Paket dimuat dari CDN resmi jsDelivr.

## Penyimpanan
- IndexedDB per pengguna: file dan model. Hapus saat keluar jika pengguna memilih "perangkat bersama".
- Supabase Storage hanya jika pengguna mengaktifkan simpan cloud. Jalur: `<user_id>/<proyek_id>/<file>`.
- Profil dan temuan yang masuk database berisi agregat. Nilai contoh dari kolom data pribadi dibuang dulu.
- Jika file lokal hilang, tampilkan "File ada di perangkat lain" dan minta unggah ulang. Cocokkan dengan sidik SHA-256.

## Batas layanan gratis yang memengaruhi rancangan
Dicek 30 Desember 2026. Cek ulang sebelum rilis karena bisa berubah.

| Layanan | Batas | Akibat |
|---|---|---|
| Supabase | 500 MB database, 1 GB file, 2 proyek aktif, berhenti setelah 1 minggu sepi | Isi CSV tidak masuk database |
| Render | 512 MB RAM, tidur setelah 15 menit, bangun sekitar 1 menit | Fitur utama tidak bergantung pada backend |
| Groq | 100 permintaan per hari per model di halaman batas resmi | Asisten opsional, ada versi tanpa LLM |

## Tabel
Lihat `database/0001_awal.sql`: `proyek`, `dataset`, `kontrak`, `pemeriksaan`, `eksperimen`, `kunci_api`, `pemakaian`. Foreign key gabungan dengan `user_id` mencegah data menempel ke proyek orang lain.
