# Tahap 7: API dan asisten

Salin teks di bawah ini ke Antigravity.

---

Baca `AGENTS.md`, `docs/02-fitur.md`, dan dokumen lain yang terkait. Lihat juga `prototipe/index.html`.

**Kerjakan:** Kerjakan backend sesuai `docs/07-api.md`: kunci API, periksa kontrak, asisten, dan hapus akun. Lalu E5, C10, I3, dan A4. Backend mengimpor `racik_mesin.data` dan `racik_mesin.kontrak` saja.

**Batasan:** Setiap query dengan secret key wajib menyaring `user_id`.

**Selesai jika:** Tes mencakup kunci dicabut, kontrak milik orang lain, kuota habis, dan LLM mati. Pemakaian memori saat memeriksa CSV 2 MB di bawah 400 MB. Query yang mencoba membaca file ditolak DuckDB.

Mulai dengan rencana singkat: file yang akan dibuat atau diubah, risiko, dan pertanyaan yang benar-benar perlu dijawab. Tunggu persetujuan saya sebelum menulis kode. Di akhir, jalankan pemeriksaan di `AGENTS.md`, laporkan hasil aslinya, dan sebutkan yang belum selesai. Jangan commit atau push.
