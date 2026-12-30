# RacikData

Web untuk menjaga, mengolah, dan memodelkan data tabel tanpa menulis kode. Intinya **kontrak data**: aturan tentang bentuk data yang benar. Data yang melanggar kontrak tidak bisa masuk ke model atau prediksi.

## Mulai dari sini
1. Buka `prototipe/index.html` di browser. Klik semua menunya.
2. Baca `docs/01-produk.md` dan `docs/02-fitur.md`.
3. Ikuti `PANDUAN-SETUP.md` dari langkah 1.
4. Buka folder ini di Antigravity, lalu kirim isi `prompt/tahap-0.md`. Lanjut satu tahap setiap kali.

## Isi folder
| Folder atau file | Isi | Status |
|---|---|---|
| `AGENTS.md` | Aturan yang dibaca agent Antigravity | Siap |
| `PANDUAN-SETUP.md` | Langkah membuat akun, kunci, dan deploy | Siap |
| `docs/` | Rancangan lengkap | Siap |
| `prompt/` | Prompt tahap 0 sampai 8 | Siap |
| `prototipe/` | Tampilan yang bisa diklik. Tombol aksinya hanya simulasi | Contoh desain |
| `mesin/` | Mesin Python: kontrak, latih, label, klaster, ekspor | Berjalan, 31 tes lulus |
| `database/` | Skema Supabase dengan hak akses per pengguna | Diuji di PostgreSQL 16 |
| `kontrak/` | Contoh kontrak dan skema resmi ODCS v3.1.0 | Siap |
| `contoh-data/` | Data sintetis dengan masalah yang sengaja ditanam | Siap |
| `env/` | Contoh isi file rahasia, tanpa nilai asli | Siap |

Belum dibuat: aplikasi web dan backend. Itu tugas agent, tahap demi tahap.

## Yang sudah dibuktikan
Mesin dijalankan di Chrome dengan Pyodide 314.0.8 pada data sintetis 11 kolom, 5 lipatan. Waktu di laptop pengguna bisa berbeda.

| Pekerjaan | 1.000 baris | 5.000 baris | 20.000 baris |
|---|---|---|---|
| Periksa kontrak | 0,02 detik | 0,02 detik | 0,05 detik |
| Logistic Regression | 0,7 detik | 0,7 detik | 1,2 detik |
| Random Forest | 2,0 detik | 4,4 detik | 15,5 detik |
| Periksa label | 1,6 detik | 4,8 detik | 20,8 detik |

Tiga model yang disimpan dari browser memberi prediksi yang sama persis saat dibuka di Python desktop dengan versi library yang sama.

## Menjalankan tes mesin
```
python -m venv .venv
.venv\Scripts\activate
pip install -r mesin/requirements-dev.txt
python -m pytest mesin/tests
```
Butuh Python 3.11 atau lebih baru.
