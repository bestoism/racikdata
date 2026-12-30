# 7. API backend

Alamat dasar: `/v1`. Semua galat berbentuk `{ "kode": "...", "pesan": "..." }`.

| Metode | Alamat | Akses | Fungsi |
|---|---|---|---|
| GET | `/sehat` | Publik | Cek layanan dan satu query database |
| POST | `/v1/kunci` | Token pengguna | Buat kunci, tampil satu kali |
| DELETE | `/v1/kunci/{id}` | Token pengguna | Cabut kunci |
| POST | `/v1/kontrak/{id}/periksa` | Kunci API | Periksa CSV maksimal 2 MB |
| POST | `/v1/asisten` | Token pengguna | Jelaskan metadata atau tulis SQL |
| DELETE | `/v1/akun` | Token pengguna | Hapus file Storage, lalu akun |

## Kunci API
- Bentuk `rd_` ditambah 32 byte acak. Simpan hanya SHA-256 dan 8 karakter awal.
- Backend memakai kunci rahasia Supabase yang melewati RLS. Karena itu setiap query wajib menyaring `user_id` dari pemilik kunci atau token.
- Kontrak milik orang lain dibalas 404, bukan 403.

## Balasan periksa
```json
{
  "status": "ditolak",
  "kontrak": {"nama": "Data pelanggan", "versi": "1.0.0"},
  "baris": 50,
  "temuan": [
    {"kolom": "lama_bulan", "aturan": "min", "jumlah": 1, "contoh_baris": [9], "tingkat": "tolak", "pesan": "lama_bulan minimal 0."}
  ]
}
```
Data yang melanggar tetap dibalas 200, karena pemeriksaannya berhasil. Kode 4xx untuk permintaan yang salah.

## Asisten
- Masukan dibatasi 4.000 karakter: tipe kolom, agregat, dan pertanyaan. Nama kolom adalah data, bukan perintah.
- Keluaran divalidasi dengan skema. SQL dijalankan di browser, tidak pernah di backend.
- SQL dijalankan di DuckDB setelah tabel disalin, lalu `enable_external_access=false` dan `lock_configuration=true`. Terima satu perintah SELECT saja dan batasi hasil 1.000 baris.
- Batas: 5 per pengguna per hari dan 80 untuk semua pengguna per hari. Jika habis, pakai penjelasan berbasis aturan.

## Batas lain
API periksa: 100 per pengguna per hari lewat fungsi `pakai_kuota`. CORS hanya untuk alamat frontend.
