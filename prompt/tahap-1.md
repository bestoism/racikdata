# Tahap 1: Mesin di browser

Salin teks di bawah ini ke Antigravity.

---

Baca `AGENTS.md`, `docs/02-fitur.md`, dan dokumen lain yang terkait. Lihat juga `prototipe/index.html`.

**Kerjakan:** Buat Web Worker sesuai `docs/04-arsitektur.md`. Muat Pyodide 314.0.8, pandas, scikit-learn, dan paket `mesin/racik_mesin` yang dikemas saat build. Buat klien TypeScript bertipe dengan progres, galat, dan batal. Sediakan halaman uji khusus development.

**Batasan:** Jangan menulis ulang rumus Python ke TypeScript.

**Selesai jika:** Playwright melatih data contoh di browser dan mendapat F1 makro uji 0,828 dengan toleransi 0,01. Batal menghentikan worker dan pekerjaan berikutnya tetap berjalan.

Mulai dengan rencana singkat: file yang akan dibuat atau diubah, risiko, dan pertanyaan yang benar-benar perlu dijawab. Tunggu persetujuan saya sebelum menulis kode. Di akhir, jalankan pemeriksaan di `AGENTS.md`, laporkan hasil aslinya, dan sebutkan yang belum selesai. Jangan commit atau push.
