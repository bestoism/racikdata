import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  POLA_PRIBADI,
  hitungKoreksiTipeSetelahResep,
  resepBerisiPenanda,
  sanitasiResepUntukCloud,
} from "../src/lib/resep/sanitasi";
import type { LangkahResep } from "../src/lib/mesin/tipe";

const JALUR_TRANSAKSI_KOTOR = path.resolve(
  __dirname,
  "..",
  "..",
  "contoh-data",
  "transaksi_kotor.csv",
);

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  role: "authenticated",
  email: "akun-a@contoh.lokal",
  user_metadata: { user_name: "pengguna-a" },
  app_metadata: { provider: "github", providers: ["github"] },
  created_at: "2026-12-30T00:00:00.000Z",
};

function buatSesiPalsu() {
  return {
    access_token: `token-palsu-${USER_A.id}`,
    refresh_token: `refresh-palsu-${USER_A.id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: USER_A,
  };
}

async function pasangKonfigSupabaseUji(page: Page): Promise<void> {
  const sesi = buatSesiPalsu();
  await page.addInitScript((s) => {
    window.__RACIKDATA_UJI_SUPABASE__ = {
      url: "https://supabase-uji.invalid",
      kunci: "sb_publishable_uji_ci_tanpa_rahasia",
    };
    window.localStorage.setItem("racikdata-auth-token", JSON.stringify(s));
  }, sesi);
}

test.describe("Tahap 4B: Pembersihan data dan resep (D1 sampai D6)", () => {
  test("unit sanitasi resep: POLA_PRIBADI setara kontrak.py, kolom null/satu/daftar, penanda hanya baca, dan koreksiTipe setelah ubah_tipe", async () => {
    // 1. POLA_PRIBADI setara kontrak.py
    expect(POLA_PRIBADI.test("nama_pelanggan")).toBe(true);
    expect(POLA_PRIBADI.test("no_hp")).toBe(true);
    expect(POLA_PRIBADI.test("email")).toBe(true);
    expect(POLA_PRIBADI.test("provinsi")).toBe(false);

    // 2. Sanitasi resep mencakup kolom null, satu nama, dan daftar nama
    const semuaKolom = ["id", "provinsi", "nama_pelanggan", "no_hp"];
    const kontrakPribadi = new Set<string>(["provinsi"]);
    const resepAsli: LangkahResep[] = [
      { jenis: "isi_kosong", kolom: null, nilai: "rahasia-null" },
      { jenis: "isi_kosong", kolom: "no_hp", nilai: "08123456789" },
      {
        jenis: "seragamkan",
        kolom: ["id", "provinsi"],
        peta: { Jatim: "Jawa Timur" },
      },
      { jenis: "isi_kosong", kolom: "id", nilai: "0" },
    ];

    const bersih = sanitasiResepUntukCloud(
      resepAsli,
      semuaKolom,
      kontrakPribadi,
    );
    const teks = JSON.stringify(bersih);
    expect(teks).not.toContain("rahasia-null");
    expect(teks).not.toContain("08123456789");
    expect(teks).not.toContain("Jatim");
    expect(teks).not.toContain("Jawa Timur");
    // Nama kolom tetap boleh dikirim, dan kolom non-pribadi (id) tetap membawa nilainya
    expect(teks).toContain('"no_hp"');
    expect(teks).toContain('"provinsi"');
    expect(bersih[0]).toMatchObject({
      jenis: "isi_kosong",
      kolom: null,
      nilai_disamarkan: true,
    });
    expect(bersih[1]).toMatchObject({
      jenis: "isi_kosong",
      kolom: "no_hp",
      nilai_disamarkan: true,
    });
    expect(bersih[2]).toMatchObject({
      jenis: "seragamkan",
      kolom: ["id", "provinsi"],
      peta_disamarkan: true,
      jumlah_pasangan: 1,
    });
    expect(bersih[3]).toMatchObject({
      jenis: "isi_kosong",
      kolom: "id",
      nilai: "0",
    });

    // 3. Penanda terdeteksi oleh resepBerisiPenanda
    expect(resepBerisiPenanda(bersih)).toBe(true);
    expect(resepBerisiPenanda([{ jenis: "rapikan_spasi", kolom: null }])).toBe(
      false,
    );

    // 4. koreksiTipe untuk kolom yang diubah ubah_tipe dihapus, kolom lain dipertahankan
    const koreksiBaru = hitungKoreksiTipeSetelahResep(
      { nilai: "teks", tanggal: "teks", metode: "kategori" },
      [
        { jenis: "ubah_tipe", kolom: "nilai", ke: "desimal", desimal: "," },
        {
          jenis: "ubah_tipe",
          kolom: ["tanggal"],
          ke: "tanggal",
          format: "hari_dulu",
        },
      ],
      ["id_transaksi", "provinsi", "nilai", "tanggal", "metode"],
    );
    expect(koreksiBaru).toEqual({ metode: "kategori" });
  });

  test("alur penuh transaksi_kotor.csv: 5 saran, setujui terbalik urutan tetap 200 baris & SHA-256 sama, peringatan seragamkan tanpa spasi, nilai gagal baris 13, 39, 61, batal lalu pratinjau ulang, versi baru tanpa warisan kontrak & hapus induk ditolak", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1320, height: 900 });

    // 1. Unggah transaksi_kotor.csv di halaman Data dan simpan Versi 1
    await page.goto("/proyek/uji-t4b/data");
    await page
      .getByTestId("input-unggah-csv")
      .setInputFiles(JALUR_TRANSAKSI_KOTOR);
    await expect(page.getByTestId("tombol-simpan-versi")).toBeVisible({
      timeout: 180_000,
    });
    await page.getByTestId("tombol-simpan-versi").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible();
    await expect(page.getByTestId("stat-baris")).toHaveText("203");
    const shaV1 = await page
      .getByTestId("versi-item-1")
      .getAttribute("data-sha256");

    // Buat & aktifkan kontrak dari Versi 1 TANPA koreksi tipe terlebih dahulu:
    // di mesin 0.1.5, kolom tanggal wajib ditebak "tanggal", hasil "Ditolak", dan satu-satunya temuan adalah tanggal di baris 61.
    await page.goto("/proyek/uji-t4b/kontrak");
    await page.getByTestId("tombol-usulkan-kontrak").click();
    await expect(page.getByTestId("editor-kontrak")).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByTestId("aturan-tipe-tanggal")).toHaveValue(
      "tanggal",
    );
    await page.getByTestId("tombol-buka-aktifkan").click();
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();
    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Aktif",
    );
    await page.getByTestId("tombol-periksa-data-proyek").click();
    await expect(page.getByTestId("pita-status-badge")).toHaveText("Ditolak", {
      timeout: 120_000,
    });
    await expect(
      page.locator('[data-testid="daftar-temuan-teks"] [data-testid^="temuan-item-"]'),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("temuan-item-tanggal-tipe"),
    ).toContainText("Jumlah total: 1");
    await expect(
      page.getByTestId("temuan-item-tanggal-tipe"),
    ).toContainText("61");

    // Kembali ke halaman Data untuk memberi koreksi tipe pada nilai (nanti terhapus setelah ubah_tipe) dan metode (tetap)
    await page.goto("/proyek/uji-t4b/data");
    await page.getByTestId("pilih-tipe-nilai").selectOption("kategori");
    await page.getByTestId("pilih-tipe-metode").selectOption("teks");
    await expect(page.getByTestId("tanda-koreksi-nilai")).toBeVisible();
    await expect(page.getByTestId("tanda-koreksi-metode")).toBeVisible();

    // 2. Buka halaman Bersihkan -> pastikan 5 saran muncul sesuai urutan dan tidak ada yang jalan otomatis
    await page.goto("/proyek/uji-t4b/bersihkan");
    await expect(page.getByTestId("saran-item-4")).toBeVisible({
      timeout: 120_000,
    });

    const urutanSaran: Array<[string | null, string | null]> = [];
    for (let i = 0; i < 5; i += 1) {
      const el = page.getByTestId(`saran-item-${i}`);
      urutanSaran.push([
        await el.getAttribute("data-jenis"),
        await el.getAttribute("data-kolom"),
      ]);
    }
    expect(urutanSaran).toEqual([
      ["rapikan_spasi", "semua kolom"],
      ["seragamkan", "provinsi"],
      ["ubah_tipe", "nilai"],
      ["ubah_tipe", "tanggal"],
      ["hapus_duplikat", "semua kolom"],
    ]);

    // Belum ada langkah resep yang berjalan otomatis
    await expect(page.getByTestId("panel-resep-aktif")).toContainText(
      "Resep (0 langkah)",
    );

    // Opsi "Biarkan kosong ke model" tidak menambah langkah dan menjelaskan median/modus di Pipeline data latih
    await page.getByTestId("tombol-biarkan-ke-model").click();
    await expect(page.getByTestId("info-biarkan-ke-model")).toContainText(
      "median",
    );
    await expect(page.getByTestId("info-biarkan-ke-model")).toContainText(
      "data latih",
    );
    await expect(page.getByTestId("panel-resep-aktif")).toContainText(
      "Resep (0 langkah)",
    );

    // Tanda desimal angka & urutan tanggal terlihat dan bisa diganti
    await expect(page.getByTestId("saran-desimal-2")).toHaveValue(",");
    await expect(page.getByTestId("saran-format-tanggal-3")).toHaveValue(
      "hari_dulu",
    );

    // 3. Setujui dari BAWAH ke ATAS (4, 3, 2, 1, 0):
    // Saat seragamkan (1) disetujui sebelum rapikan_spasi (0), muncul peringatan spasi!
    await page.getByTestId("tombol-setujui-saran-4").click();
    await page.getByTestId("tombol-setujui-saran-3").click();
    await page.getByTestId("tombol-setujui-saran-2").click();
    await page.getByTestId("tombol-setujui-saran-1").click();
    await expect(
      page.getByTestId("peringatan-seragamkan-tanpa-spasi"),
    ).toBeVisible();

    // Setujui rapikan_spasi (0) -> otomatis masuk posisi 0, peringatan hilang
    await page.getByTestId("tombol-setujui-saran-0").click();
    await expect(
      page.getByTestId("peringatan-seragamkan-tanpa-spasi"),
    ).toHaveCount(0);

    // Pastikan urutan di resep mengikuti urutan sarankan_resep, bukan urutan klik
    const urutanResep: Array<[string | null, string | null]> = [];
    for (let i = 0; i < 5; i += 1) {
      const el = page.getByTestId(`resep-langkah-${i}`);
      urutanResep.push([
        await el.getAttribute("data-jenis"),
        await el.getAttribute("data-kolom"),
      ]);
    }
    expect(urutanResep).toEqual([
      ["rapikan_spasi", "semua kolom"],
      ["seragamkan", "provinsi"],
      ["ubah_tipe", "nilai"],
      ["ubah_tipe", "tanggal"],
      ["hapus_duplikat", "semua kolom"],
    ]);

    // Uji urutkan (geser naik/turun) + urungkan + ulangi
    await page.getByTestId("langkah-turun-0").click();
    await expect(page.getByTestId("resep-langkah-0")).toHaveAttribute(
      "data-jenis",
      "seragamkan",
    );
    await page.getByTestId("tombol-urungkan").click();
    await expect(page.getByTestId("resep-langkah-0")).toHaveAttribute(
      "data-jenis",
      "rapikan_spasi",
    );
    await page.getByTestId("tombol-ulangi").click();
    await expect(page.getByTestId("resep-langkah-0")).toHaveAttribute(
      "data-jenis",
      "seragamkan",
    );
    await page.getByTestId("tombol-urungkan").click();
    await expect(page.getByTestId("resep-langkah-0")).toHaveAttribute(
      "data-jenis",
      "rapikan_spasi",
    );

    // 4. Jalankan Pratinjau resep -> cek 200 baris, 3 baris dihapus, nilai gagal 2 di nilai (13, 39) & 1 di tanggal (61)
    await page.getByTestId("tombol-pratinjau-resep").click();
    await expect(page.getByTestId("panel-pratinjau-resep")).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByTestId("pratinjau-baris-hasil")).toHaveText("200");
    await expect(page.getByTestId("pratinjau-baris-dihapus")).toHaveText("3");
    await expect(page.getByTestId("pratinjau-nilai-gagal")).toHaveText("3");

    await expect(page.getByTestId("laporan-langkah-3")).toContainText(
      "Nilai gagal diubah: 2",
    );
    await expect(page.getByTestId("laporan-langkah-3")).toContainText(
      "13, 39",
    );
    await expect(page.getByTestId("laporan-langkah-4")).toContainText(
      "Nilai gagal diubah: 1",
    );
    await expect(page.getByTestId("laporan-langkah-4")).toContainText("61");
    await expect(page.getByTestId("laporan-langkah-5")).toContainText(
      "maksimal 50 contoh baris",
    );

    // 5. Klik Terapkan resep -> muncul konfirmasi nilai gagal jadi kosong -> konfirmasi simpan Versi 2
    await page.getByTestId("tombol-terapkan-resep").click();
    await expect(page.getByTestId("konfirmasi-nilai-gagal")).toContainText(
      "menjadi kosong",
    );
    await page.getByTestId("tombol-konfirmasi-simpan-gagal").click();
    await expect(page.getByTestId("info-bersihkan")).toContainText(
      "Berhasil menyimpan Versi 2",
      { timeout: 120_000 },
    );

    // 6. Cek di halaman Data: Versi 2 = 200 baris, provinsi 4 nilai unik, koreksi nilai terhapus (metode tetap), tidak warisi status kontrak, Versi 1 tetap utuh & hapus Versi 1 ditolak
    await page.goto("/proyek/uji-t4b/data");
    await expect(page.getByTestId("versi-item-2")).toBeVisible();
    await expect(page.getByTestId("versi-item-2")).toContainText(
      "Hasil bersihkan (5 langkah resep)",
    );
    await expect(page.getByTestId("stat-baris")).toHaveText("200");
    await expect(
      page.getByTestId("profil-kolom-provinsi").locator("td").nth(3),
    ).toHaveText("4");
    await expect(page.getByTestId("tanda-koreksi-nilai")).toHaveCount(0);
    await expect(page.getByTestId("tanda-koreksi-metode")).toBeVisible();
    // Versi 2 belum punya hasil pemeriksaan kontrak
    await expect(page.getByTestId("status-kontrak-pada-data")).toHaveCount(0);

    const shaV2DariTerbalik = await page
      .getByTestId("versi-item-2")
      .getAttribute("data-sha256");
    expect(shaV2DariTerbalik).toMatch(/^[a-f0-9]{64}$/);
    expect(shaV2DariTerbalik).not.toBe(shaV1);

    // Versi 1 tetap utuh
    expect(
      await page.getByTestId("versi-item-1").getAttribute("data-sha256"),
    ).toBe(shaV1);
    await expect(page.getByTestId("versi-item-1")).toContainText("203 baris");

    // Hapus versi induk (Versi 1) ditolak karena masih punya turunan Versi 2
    await page.getByTestId("tombol-hapus-versi-1").click();
    await page.getByTestId("konfirmasi-hapus-versi-1").click();
    await expect(page.getByTestId("galat-aksi-data")).toContainText("induk");
    await expect(page.getByTestId("versi-item-1")).toBeVisible();

    // 7. Kembali ke Bersihkan: pilih Versi 1, uji BATAL saat memuat lalu pratinjau ulang sampai berhasil, dan simpan dari urutan klik normal -> SHA-256 harus identik dengan Versi 2!
    await page.goto("/proyek/uji-t4b/bersihkan");
    // Tunggu proses muat awal selesai atau batalkan saat memuat untuk uji batal -> pulih
    await expect(page.getByTestId("progres-bersihkan")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("tombol-batal-bersihkan").click();
    await expect(page.getByTestId("info-bersihkan")).toContainText(
      "dibatalkan",
    );

    // Pilih Versi 1 lalu muat saran lagi setelah dibatalkan (worker dimuat ulang dan data dibaca ulang)
    const nilaiOpsiV1 = await page
      .locator('[data-testid="pilih-versi-sumber"] option')
      .first()
      .getAttribute("value");
    await page.getByTestId("pilih-versi-sumber").selectOption(nilaiOpsiV1!);
    await expect(page.getByTestId("saran-item-4")).toBeVisible({
      timeout: 120_000,
    });

    // Setujui dari atas ke bawah (0 -> 4)
    for (let i = 0; i < 5; i += 1) {
      await page.getByTestId(`tombol-setujui-saran-${i}`).click();
    }
    await page.getByTestId("tombol-pratinjau-resep").click();
    await expect(page.getByTestId("pratinjau-baris-hasil")).toHaveText("200", {
      timeout: 120_000,
    });

    await page.getByTestId("tombol-terapkan-resep").click();
    await page.getByTestId("tombol-konfirmasi-simpan-gagal").click();
    await expect(page.getByTestId("info-bersihkan")).toContainText(
      "Berhasil menyimpan Versi 3",
      { timeout: 120_000 },
    );

    // Pastikan SHA-256 Versi 3 (urutan klik atas-bawah) SAMA PERSIS dengan Versi 2 (urutan klik bawah-atas)
    await page.goto("/proyek/uji-t4b/data");
    const shaV3 = await page
      .getByTestId("versi-item-3")
      .getAttribute("data-sha256");
    expect(shaV3).toBe(shaV2DariTerbalik);

    // 8. Pilih Versi 2 (sudah bersih), jalankan rapikan_spasi -> hasil sama dengan data awal, TIDAK membuat Versi 4
    await page.goto("/proyek/uji-t4b/bersihkan");
    await expect(page.getByTestId("saran-kosong")).toBeVisible({
      timeout: 120_000,
    });
    await page.getByTestId("tombol-tambah-langkah-manual").click();
    await page.getByTestId("tombol-terapkan-resep").click();
    await expect(page.getByTestId("info-bersihkan")).toContainText(
      "sama persis dengan data awal",
      { timeout: 120_000 },
    );
    await page.goto("/proyek/uji-t4b/data");
    await expect(page.getByTestId("versi-item-4")).toHaveCount(0);
  });

  test("mode akun: penyamaran data pribadi dari kontrak pada saran/pasangan/pratinjau, riwayat resep cloud hanya baca, gagal simpan cloud retry tanpa kembaran, dan tolak hapus versi induk dari FK server", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await pasangKonfigSupabaseUji(page);

    const proyekId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa444b";
    const datasetV1CloudId = "cccccccc-cccc-4ccc-8ccc-cccccccc0001";
    const datasetCloudBertandaId = "cccccccc-cccc-4ccc-8ccc-cccccccc0099";

    const datasetDb: Array<Record<string, unknown>> = [
      {
        id: datasetV1CloudId,
        proyek_id: proyekId,
        user_id: USER_A.id,
        nama: "transaksi_kotor.csv",
        versi: 1,
        induk_id: null,
        sidik_sha256: "f".repeat(64),
        baris: 203,
        kolom: 6,
        profil: {
          baris: 203,
          jumlah_kolom: 6,
          duplikat: 3,
          desimal: ".",
          asal: "unggah",
          koreksi_tipe: {},
          versi_mesin: "0.1.5",
          hash_mesin: "uji",
          kolom: [],
        },
        resep: [],
        jalur_storage: null,
        dibuat: "2026-12-30T00:00:00.000Z",
      },
      {
        id: datasetCloudBertandaId,
        proyek_id: proyekId,
        user_id: USER_A.id,
        nama: "perangkat_lain.csv",
        versi: 9,
        induk_id: datasetV1CloudId,
        sidik_sha256: "9".repeat(64),
        baris: 100,
        kolom: 2,
        profil: {
          baris: 100,
          jumlah_kolom: 2,
          duplikat: 0,
          desimal: ".",
          asal: "bersihkan",
          koreksi_tipe: {},
          versi_mesin: "0.1.5",
          hash_mesin: "uji",
          kolom: [],
        },
        resep: [
          {
            jenis: "seragamkan",
            kolom: "provinsi",
            peta_disamarkan: true,
            jumlah_pasangan: 5,
          },
        ],
        jalur_storage: null,
        dibuat: "2026-12-30T00:10:00.000Z",
      },
    ];

    const kontrakDb = [
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddd0001",
        proyek_id: proyekId,
        user_id: USER_A.id,
        nama: "transaksi",
        versi: "1.0.0",
        status: "aktif",
        catatan: "Tandai provinsi sebagai data pribadi",
        dibuat: "2026-12-30T00:00:00.000Z",
        isi: {
          nama: "transaksi",
          versi: "1.0.0",
          status: "aktif",
          tabel: { min_baris: 1 },
          kolom: [
            {
              nama: "provinsi",
              tipe: "kategori",
              wajib: true,
              unik: false,
              data_pribadi: true,
              tingkat: "tolak",
            },
          ],
        },
      },
    ];

    let gagalkanPostDatasetPertama = true;
    const payloadDatasetMasuk: Array<Record<string, unknown>> = [];

    await page.route("**/auth/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/user")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(USER_A),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buatSesiPalsu()),
      });
    });

    await page.route("**/rest/v1/**", async (route) => {
      const req = route.request();
      const method = req.method();
      const url = new URL(req.url());
      const pathname = url.pathname;

      if (pathname.endsWith("/proyek")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: proyekId,
            user_id: USER_A.id,
            nama: "Proyek Bersihkan Akun",
            deskripsi: "",
            dibuat: "2026-12-30T00:00:00.000Z",
            diubah: "2026-12-30T00:00:00.000Z",
          }),
        });
      }

      if (pathname.endsWith("/kontrak")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(kontrakDb),
        });
      }

      if (pathname.endsWith("/pemeriksaan")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
      }

      if (pathname.endsWith("/dataset")) {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(datasetDb),
          });
        }
        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadDatasetMasuk.push(body);
          if (body.versi === 2 && gagalkanPostDatasetPertama) {
            gagalkanPostDatasetPertama = false;
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ message: "Simulasi server gagal" }),
            });
          }
          const id =
            typeof body.id === "string" ? body.id : datasetV1CloudId;
          const baris = {
            id,
            user_id: USER_A.id,
            dibuat: new Date().toISOString(),
            ...body,
          };
          const idx = datasetDb.findIndex((d) => d.id === id);
          if (idx >= 0) {
            datasetDb[idx] = baris;
          } else {
            datasetDb.push(baris);
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(baris),
          });
        }
        if (method === "DELETE") {
          // Simulasi penolakan foreign key Postgres 23503 saat hapus versi induk
          return route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({
              code: "23503",
              message:
                'update or delete on table "dataset" violates foreign key constraint "dataset_induk_id_fkey"',
            }),
          });
        }
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    // 1. Unggah transaksi_kotor.csv sebagai Versi 1 di proyek akun
    await page.goto(`/proyek/${proyekId}/data`);
    await page
      .getByTestId("input-unggah-csv")
      .setInputFiles(JALUR_TRANSAKSI_KOTOR);
    await expect(page.getByTestId("tombol-simpan-versi")).toBeVisible({
      timeout: 180_000,
    });
    await page.getByTestId("tombol-simpan-versi").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible();

    // Pastikan unggahan biasa mengirim induk_id: null
    const postV1 = payloadDatasetMasuk.find((p) => p.versi === 1)!;
    expect(postV1.induk_id).toBeNull();

    // 2. Buka Bersihkan -> pastikan riwayat cloud bertanda tampil hanya baca dan kolom provinsi disamarkan di saran & pasangan & pratinjau
    await page.goto(`/proyek/${proyekId}/bersihkan`);
    await expect(page.getByTestId("panel-riwayat-resep-cloud")).toContainText(
      "hanya baca",
    );
    await expect(page.getByTestId("saran-item-1")).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByTestId("saran-pribadi-info-1")).toBeVisible();
    await expect(page.getByTestId("saran-item-1")).toContainText(
      "*** (disamarkan)",
    );
    await expect(page.getByTestId("saran-item-1")).not.toContainText("Jatim");

    // Setujui spasi (0) dan seragamkan provinsi (1) -> pratinjau juga menyamarkan provinsi
    await page.getByTestId("tombol-setujui-saran-0").click();
    await page.getByTestId("tombol-setujui-saran-1").click();
    await expect(page.getByTestId("info-privasi-resep")).toContainText(
      "hanya tersimpan di browser ini",
    );
    await expect(page.getByTestId("resep-langkah-1")).toContainText(
      "*** (disamarkan)",
    );
    await expect(page.getByTestId("resep-langkah-1")).not.toContainText(
      "Jatim",
    );

    await page.getByTestId("tombol-pratinjau-resep").click();
    await expect(page.getByTestId("tabel-pratinjau-resep")).toContainText(
      "*** (disamarkan)",
      { timeout: 120_000 },
    );
    await expect(page.getByTestId("tabel-pratinjau-resep")).not.toContainText(
      "Jawa Timur",
    );

    // 3. Simpan Versi 2 -> percobaan pertama gagal di Supabase (500), versi lokal tetap ada -> klik retry kirim UUID sama tanpa kembaran!
    await page.getByTestId("tombol-terapkan-resep").click();
    await expect(
      page.getByTestId("peringatan-simpan-cloud-gagal"),
    ).toBeVisible({ timeout: 120_000 });

    await page.getByTestId("tombol-ulangi-simpan-cloud").click();
    await expect(page.getByTestId("info-bersihkan")).toContainText(
      "tanpa membuat kembaran",
    );

    const postV2Semua = payloadDatasetMasuk.filter((p) => p.versi === 2);
    expect(postV2Semua.length).toBe(2);
    // Kedua percobaan memakai UUID yang sama
    expect(postV2Semua[0].id).toBe(postV2Semua[1].id);
    // induk_id menunjuk ke Versi 1 di cloud, dan isi peta provinsi tidak terkirim
    expect(postV2Semua[1].induk_id).toBe(datasetV1CloudId);
    const teksResepV2 = JSON.stringify(postV2Semua[1].resep);
    expect(teksResepV2).toContain('"peta_disamarkan":true');
    expect(teksResepV2).toContain('"provinsi"');
    expect(teksResepV2).not.toContain("Jatim");
    expect(teksResepV2).not.toContain("Jawa Timur");

    // 4. Hapus Versi 1 di halaman Data -> server menolak FK 23503 -> tampil pesan jelas dan salinan lokal tetap ada
    await page.goto(`/proyek/${proyekId}/data`);
    await expect(page.getByTestId("versi-item-1")).toBeVisible();
    await page.getByTestId("tombol-hapus-versi-1").click();
    await page.getByTestId("konfirmasi-hapus-versi-1").click();
    await expect(page.getByTestId("galat-aksi-data")).toContainText(
      "Salinan lokal tidak dihapus",
    );
    await expect(page.getByTestId("versi-item-1")).toBeVisible();
  });
});
