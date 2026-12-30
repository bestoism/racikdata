# Panduan setup

Kerjakan berurutan. Bagian A cukup untuk mulai membangun. Bagian B dikerjakan saat siap tayang. Nama tombol di situs layanan bisa sedikit berubah.

**Jangan tempel kunci rahasia ke chat Antigravity atau AI lain.** Isi sendiri di file `.env`.

## A. Untuk mulai membangun

### 1. Siapkan laptop
- Pasang Git, Node.js LTS terbaru, Python 3.13, dan Antigravity.
- Masuk ke Antigravity dengan akun Google AI Pro kamu.
- Ekstrak ZIP ini ke `D:\RacikData`, bukan ke folder Google Drive. Sinkronisasi Drive bisa merusak `node_modules` dan `.git`.
- **Berhasil jika** `git --version`, `node --version`, dan `python --version` menampilkan angka.

### 2. Buat repo GitHub
- Buat repo kosong bernama `racikdata`. Pilih Public agar bisa jadi portofolio.
- Di terminal folder proyek:
```
git init
git add .
git status
git commit -m "Rancangan awal RacikData"
git branch -M main
git remote add origin https://github.com/USERNAME/racikdata.git
git push -u origin main
```
- **Cek dulu** di hasil `git status`: tidak boleh ada file `.env`.

### 3. Buat proyek Supabase
- Buka https://supabase.com/dashboard lalu buat proyek `racikdata`, region Singapore.
- Paket gratis hanya mengizinkan 2 proyek aktif. Jika PlayLens dan proyek lain sudah memakainya, jeda salah satu yang tidak dipakai. Jangan dihapus.
- Simpan password database di pengelola password.
- **Berhasil jika** dashboard proyek terbuka dan statusnya sehat.

### 4. Pasang database
- Buka **SQL Editor**, buat query baru.
- Salin seluruh isi `database/0001_awal.sql`, lalu jalankan sekali.
- **Berhasil jika** di Table Editor muncul 7 tabel dan di Storage muncul bucket `berkas` yang tidak publik.

### 5. Ambil kunci Supabase
- Buka **Settings**, lalu **API Keys**.
- Ambil Project URL, Publishable key (`sb_publishable_`), dan Secret key (`sb_secret_`).
- Jangan pakai kunci lama `anon` dan `service_role`, karena sedang dihentikan.

### 6. Pasang login GitHub
Login email sengaja tidak dipakai di awal, karena email bawaan Supabase hanya terkirim ke anggota tim proyek.
- Di Supabase buka **Authentication**, **Sign In / Providers**, **GitHub**. Salin Callback URL.
- Di GitHub buka **Settings**, **Developer settings**, **OAuth Apps**, **New OAuth App**.
- Homepage URL: `http://localhost:3000`. Authorization callback URL: tempel dari Supabase.
- Buat Client Secret, lalu isi Client ID dan Secret di Supabase. Aktifkan.
- Di **Authentication**, **URL Configuration**, isi Site URL `http://localhost:3000` dan Redirect URL `http://localhost:3000/**`.
- Login Google bisa menyusul lewat Google Cloud Console.

### 7. Buka di Antigravity
- Buka folder `D:\RacikData`. Antigravity membaca `AGENTS.md` otomatis.
- Pilih mode yang meminta persetujuan sebelum menjalankan perintah.
- Kirim isi `prompt/tahap-0.md`.
- Setelah agent membuat folder `frontend` dan `backend`, salin `env/frontend.env.example` menjadi `frontend/.env.local` dan `env/backend.env.example` menjadi `backend/.env`. Isi sendiri nilainya.

### 8. Kerjakan tahap demi tahap
Untuk setiap tahap: baca rencananya, setujui, coba hasilnya sendiri, lalu commit. Jangan lanjut kalau pemeriksaan tahap itu gagal.

## B. Untuk tayang di internet
Lakukan setelah tahap 5 selesai. Backend baru diperlukan di tahap 7.

### 9. Vercel untuk frontend
- Buka https://vercel.com, masuk dengan GitHub, impor repo `racikdata`.
- Root Directory: `frontend`. Isi variabel dari `frontend/.env.local`.
- Setelah tayang, tambahkan alamat Vercel ke Site URL dan Redirect URL di Supabase.
- Paket Hobby untuk pemakaian pribadi dan nonkomersial.
- **Berhasil jika** login di alamat Vercel berjalan.

### 10. Render untuk backend
- Buka https://render.com, buat **Web Service** dari repo yang sama, pilih paket **Free** dan region Singapore.
- Biarkan Root Directory kosong, karena backend memakai folder `mesin`.
- Build command: `pip install -r backend/requirements.txt`
- Start command: `uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`
- Tambahkan variabel `PYTHONPATH` berisi `mesin`, supaya backend menemukan mesin data, dan `PYTHON_VERSION` berisi versi 3.13 lengkap yang sama dengan laptopmu, misalnya `3.13.5`.
- Tambahkan variabel dari `backend/.env`. `ASAL_FRONTEND` diisi alamat Vercel.
- Isi `NEXT_PUBLIC_API_URL` di Vercel dengan alamat Render, lalu deploy ulang.
- **Berhasil jika** `https://ALAMAT.onrender.com/sehat` membalas. Panggilan pertama bisa menunggu sekitar 1 menit.

### 11. Groq, opsional
- Buka https://console.groq.com, buat API key, isi ke Render sebagai `GROQ_API_KEY`.
- Lihat halaman Limits di akunmu. Aplikasi tetap berfungsi tanpa kunci ini.

### 12. Jaga Supabase tetap aktif
Proyek gratis dijeda setelah 1 minggu tanpa aktivitas. Tahap 8 membuat GitHub Actions yang memanggil `/sehat` dua kali seminggu. GitHub bisa mematikan jadwal ini jika repo lama tidak aktif, jadi cek sesekali.

## Google Drive 5 TB
Pakai untuk cadangan: ZIP rilis, dataset uji, dan rekaman demo. Jangan jadikan penyimpanan file pengguna aplikasi.

## Kalau macet
| Gejala | Penyebab umum |
|---|---|
| Login kembali ke localhost | Site URL di Supabase belum diganti |
| `redirect_uri` ditolak | Callback di GitHub tidak sama persis dengan Supabase |
| Tabel terlihat kosong padahal ada isinya | RLS bekerja, tetapi pengguna belum masuk |
| Backend lama membalas | Render baru bangun dari tidur |
| Pyodide gagal dimuat | CDN diblokir oleh CSP, jaringan, atau ekstensi |
