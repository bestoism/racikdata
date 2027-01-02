import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import Ajv2019 from "ajv/dist/2019";
import addFormats from "ajv-formats";
import { parse as parseYaml } from "yaml";

const JALUR_BERMASALAH_CSV = path.resolve(
  __dirname,
  "..",
  "..",
  "contoh-data",
  "pelanggan_baru_bermasalah.csv",
);

const JALUR_SKEMA_ODCS = path.resolve(
  __dirname,
  "..",
  "..",
  "kontrak",
  "odcs-json-schema-v3.1.0.json",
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

test.describe("Tahap 4A: Kontrak data (C1 sampai C8)", () => {
  test("alur penuh mode coba: usul draf, data pribadi samarkan pratinjau, validasi pola Python, aktivasi, periksa pelanggan_baru_bermasalah (baris 2, 5, 9, 11), versi baru, status usang/ditolak, dan ekspor ODCS v3.1.0 valid", async ({
    page,
  }) => {
    test.setTimeout(240_000);

    await page.setViewportSize({ width: 1320, height: 900 });

    // 1. Muat data contoh pelanggan.csv di proyek mode coba
    await page.goto("/proyek/uji-t4/data");
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 180_000,
    });
    await expect(page.getByTestId("panel-pratinjau-aktif")).toContainText(
      "Bandung",
    );

    // 2. Buka halaman Kontrak data dan usulkan kontrak dari data
    await page.goto("/proyek/uji-t4/kontrak");
    await page.getByTestId("tombol-usulkan-kontrak").click();
    await expect(page.getByTestId("editor-kontrak")).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Draf",
    );

    // 3. Tandai kolom "kota" sebagai data pribadi -> nilai_sah dikosongkan dan dimatikan, pratinjau menyamarkan
    await page.getByTestId("aturan-pribadi-kota").check();
    await expect(page.getByTestId("info-data-pribadi")).toContainText("kota");
    await expect(page.getByTestId("aturan-nilai-sah-kota")).toBeDisabled();
    await expect(page.getByTestId("aturan-nilai-sah-kota")).toHaveValue("");

    // 4. Validasi pola regex oleh Python di worker (bukan JS RegExp) dan batas 200 karakter
    await page.getByTestId("aturan-pola-id_pelanggan").fill("[abc");
    await page.getByTestId("aturan-pola-id_pelanggan").blur();
    await expect(page.getByTestId("galat-kolom-id_pelanggan")).toBeVisible({
      timeout: 15_000,
    });

    await page.getByTestId("aturan-pola-id_pelanggan").fill("a".repeat(201));
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("galat-kolom-id_pelanggan")).toContainText(
      "200",
    );

    // Bersihkan pola tak sah dan simpan draf
    await page.getByTestId("aturan-pola-id_pelanggan").fill("");
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("info-kontrak")).toContainText("tersimpan");

    // 5. Cek penyamaran data pribadi di pratinjau Data (file asli di browser tidak berubah)
    await page.goto("/proyek/uji-t4/data");
    await expect(page.getByTestId("info-penyamaran-data")).toContainText(
      "file asli di browser tidak berubah",
    );
    await expect(page.getByTestId("panel-pratinjau-aktif")).toContainText(
      "*** (disamarkan)",
    );
    await expect(page.getByTestId("panel-pratinjau-aktif")).not.toContainText(
      "Bandung",
    );

    // 6. Kembali ke Kontrak data -> aktifkan draf dengan ringkasan & peringatan kategori baru
    await page.goto("/proyek/uji-t4/kontrak");
    await expect(page.getByTestId("editor-kontrak")).toBeVisible();
    await page.getByTestId("tombol-buka-aktifkan").click();
    await expect(page.getByTestId("panel-konfirmasi-aktifkan")).toContainText(
      "Kategori baru yang sah bisa ditolak",
    );
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();

    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Aktif (terkunci, baca saja)",
    );
    await expect(page.getByTestId("input-nama-kontrak")).toBeDisabled();
    await expect(page.getByTestId("aturan-wajib-id_pelanggan")).toBeDisabled();

    // 7. Periksa data proyek aktif (pelanggan.csv) -> status Lolos tersimpan pada versi data
    await page.getByTestId("tombol-periksa-data-proyek").click();
    await expect(page.getByTestId("pita-status-badge")).toHaveText("Lolos", {
      timeout: 120_000,
    });
    await expect(page.getByTestId("status-versi-data-kontrak")).toContainText(
      "Lolos",
    );

    // 8. Periksa contoh-data/pelanggan_baru_bermasalah.csv tanpa kolom target berhenti
    await page.getByTestId("abaikan-kolom-berhenti").check();
    await page
      .getByTestId("input-periksa-file-baru")
      .setInputFiles(JALUR_BERMASALAH_CSV);

    await expect(page.getByTestId("pita-status-badge")).toHaveText("Ditolak", {
      timeout: 120_000,
    });
    await expect(page.getByTestId("info-kolom-diabaikan")).toContainText(
      "berhenti",
    );
    // Kontrak tersimpan tetap memiliki kolom berhenti
    await expect(page.getByTestId("aturan-kolom-berhenti")).toBeVisible();

    // Pastikan pita kolom menyebut "contoh baris" dan daftar temuan melaporkan baris 2, 5, 9, 11
    await expect(page.getByTestId("komponen-pita-kolom")).toContainText(
      "contoh baris",
    );
    await expect(
      page.getByTestId("temuan-item-id_pelanggan-unik"),
    ).toContainText("2, 11");
    await expect(
      page.getByTestId("temuan-item-paket-nilai_sah"),
    ).toContainText("5");
    await expect(page.getByTestId("temuan-item-lama_bulan-min")).toContainText(
      "9",
    );

    // File baru tampil sebagai "File baru" di riwayat dan TIDAK mengubah status versi data aktif
    await expect(
      page.getByTestId("panel-riwayat-pemeriksaan"),
    ).toContainText("File baru");
    await expect(page.getByTestId("status-versi-data-kontrak")).toContainText(
      "Lolos",
    );

    // Uji saringan riwayat menurut status
    await page.getByTestId("filter-riwayat-ditolak").click();
    await expect(page.getByTestId("riwayat-item-ditolak")).toHaveCount(1);
    await expect(page.getByTestId("riwayat-item-lolos")).toHaveCount(0);

    await page.getByTestId("filter-riwayat-lolos").click();
    await expect(page.getByTestId("riwayat-item-lolos")).toHaveCount(1);
    await expect(page.getByTestId("riwayat-item-ditolak")).toHaveCount(0);

    await page.getByTestId("filter-riwayat-semua").click();
    await expect(page.getByTestId("riwayat-item-lolos")).toHaveCount(1);
    await expect(page.getByTestId("riwayat-item-ditolak")).toHaveCount(1);

    // Pastikan File baru tidak otomatis menjadi versi data baru di halaman Data
    await page.goto("/proyek/uji-t4/data");
    await expect(page.getByTestId("versi-item-1")).toBeVisible();
    await expect(page.getByTestId("versi-item-2")).toHaveCount(0);
    await expect(page.getByTestId("status-kontrak-pada-data")).toContainText(
      "lolos",
    );

    // 9. Buat versi baru: tolak tanpa perubahan, bandingkan_kontrak -> 2.0.0, tolak versi lebih rendah & duplikat
    await page.goto("/proyek/uji-t4/kontrak");
    await page.getByTestId("tombol-buat-versi-baru").click();
    await expect(
      page.getByTestId("ringkasan-bandingkan-kontrak"),
    ).toBeVisible();

    // Tanpa perubahan harus ditolak saat simpan (memuat Pyodide untuk bandingkan_kontrak)
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("galat-kontrak")).toContainText(
      "Belum ada perubahan aturan",
      { timeout: 120_000 },
    );

    // Ubah aturan merusak: lama_bulan min = 50 -> usulan versi otomatis 2.0.0
    await page.getByTestId("aturan-min-lama_bulan").fill("50");
    await expect(page.getByTestId("versi-usulan")).toHaveText("2.0.0", {
      timeout: 120_000,
    });

    // Masukkan nomor versi lebih rendah dari usulan -> harus ditolak
    await page.getByTestId("input-versi-kontrak").fill("1.5.0");
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("galat-kontrak")).toContainText(
      "terlalu rendah",
    );

    // Kembalikan ke 2.0.0 dan simpan draf dulu
    await page.getByTestId("input-versi-kontrak").fill("2.0.0");
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("kontrak-item-2.0.0-draf")).toBeVisible();

    // Uji tolak nomor versi duplikat untuk nama kontrak yang sama
    await page.getByTestId("kontrak-item-1.0.0-aktif").click();
    await page.getByTestId("tombol-buat-versi-baru").click();
    await page.getByTestId("aturan-min-lama_bulan").fill("50");
    await expect(page.getByTestId("versi-usulan")).toHaveText("2.0.0", {
      timeout: 30_000,
    });
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("galat-kontrak")).toContainText("sudah ada");

    // Buka kembali draf 2.0.0 dan aktifkan
    await page.getByTestId("kontrak-item-2.0.0-draf").click();
    await page.getByTestId("tombol-buka-aktifkan").click();
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();

    await expect(page.getByTestId("kontrak-item-2.0.0-aktif")).toBeVisible();
    await expect(page.getByTestId("kontrak-item-1.0.0-usang")).toBeVisible();

    // Hasil lama terhadap 1.0.0 sekarang dianggap usang
    await expect(page.getByTestId("status-versi-data-kontrak")).toContainText(
      "usang",
    );

    // Periksa data proyek terhadap 2.0.0 (lama_bulan min 50) -> Ditolak tersimpan pada versi data
    await page.getByTestId("tombol-periksa-data-proyek").click();
    await expect(page.getByTestId("pita-status-badge")).toHaveText("Ditolak", {
      timeout: 120_000,
    });
    await expect(page.getByTestId("status-versi-data-kontrak")).toContainText(
      "Ditolak",
    );

    // 10. Ekspor ODCS v3.1.0 sebagai YAML dan validasi dengan skema resmi kontrak/odcs-json-schema-v3.1.0.json
    await expect(page.getByTestId("batasan-odcs")).toContainText(
      "Batasan ekspor ODCS v3.1.0",
    );
    const tungguUnduh = page.waitForEvent("download");
    await page.getByTestId("tombol-unduh-odcs").click();
    const unduhan = await tungguUnduh;
    expect(unduhan.suggestedFilename()).toMatch(/-odcs\.yaml$/);

    const jalurUnduh = await unduhan.path();
    expect(jalurUnduh).not.toBeNull();
    const isiYaml = fs.readFileSync(jalurUnduh!, "utf8");
    const objekOdcs = parseYaml(isiYaml);

    const skemaOdcs = JSON.parse(fs.readFileSync(JALUR_SKEMA_ODCS, "utf8"));
    const ajv = new Ajv2019({ allErrors: true, strict: false });
    addFormats(ajv);
    const validasi = ajv.compile(skemaOdcs);
    const sah = validasi(objekOdcs);
    expect(sah, JSON.stringify(validasi.errors)).toBe(true);

    // 11. Verifikasi status Ditolak terlihat di halaman Data dan Beranda proyek
    await page.goto("/proyek/uji-t4/data");
    await expect(page.getByTestId("status-kontrak-pada-data")).toContainText(
      "ditolak",
    );

    await page.goto("/proyek/uji-t4");
    await expect(page.getByRole("main")).toContainText("v2.0.0");
    await expect(page.getByRole("main")).toContainText("Kontrak ditolak");
    await expect(page.getByTestId("komponen-pita-kolom")).toBeVisible();
  });

  test("mode akun: aktivasi memanggil RPC aktifkan_kontrak, draf data pribadi tanpa nilai_sah, dan gagal simpan riwayat tetap menampilkan hasil", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await pasangKonfigSupabaseUji(page);

    const proyekId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa4444";
    const kontrakId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb4444";
    let rpcAktifkanDipanggil = false;
    const kontrakDb: Array<Record<string, unknown>> = [
      {
        id: kontrakId,
        proyek_id: proyekId,
        user_id: USER_A.id,
        nama: "pelanggan",
        versi: "1.0.0",
        status: "draf",
        catatan: "Draf uji akun",
        dibuat: "2026-12-30T00:00:00.000Z",
        diubah: "2026-12-30T00:00:00.000Z",
        isi: {
          nama: "pelanggan",
          versi: "1.0.0",
          status: "draf",
          tabel: { min_baris: 1 },
          kolom: [
            {
              nama: "id_pelanggan",
              tipe: "teks",
              wajib: true,
              unik: true,
              data_pribadi: false,
              tingkat: "tolak",
            },
            {
              nama: "paket",
              tipe: "kategori",
              wajib: true,
              unik: false,
              data_pribadi: false,
              nilai_sah: ["Dasar", "Plus", "Pro"],
              tingkat: "tolak",
            },
            {
              nama: "lama_bulan",
              tipe: "bilangan_bulat",
              wajib: true,
              unik: false,
              min: 1,
              maks: 48,
              data_pribadi: false,
              tingkat: "tolak",
            },
            {
              nama: "kota",
              tipe: "kategori",
              wajib: true,
              unik: false,
              nilai_sah: ["Bandung", "Jakarta"],
              data_pribadi: false,
              tingkat: "tolak",
            },
            {
              nama: "berhenti",
              tipe: "kategori",
              wajib: true,
              unik: false,
              nilai_sah: ["ya", "tidak"],
              data_pribadi: false,
              tingkat: "tolak",
            },
          ],
        },
      },
    ];
    let payloadPatchKontrak: Record<string, unknown> | null = null;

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
            nama: "Proyek Kontrak Akun",
            deskripsi: "",
            dibuat: "2026-12-30T00:00:00.000Z",
            diubah: "2026-12-30T00:00:00.000Z",
          }),
        });
      }

      if (pathname.endsWith("/dataset")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
      }

      if (pathname.endsWith("/kontrak")) {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(kontrakDb),
          });
        }
        if (method === "PATCH") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadPatchKontrak = body;
          kontrakDb[0] = { ...kontrakDb[0], ...body };
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(kontrakDb[0]),
          });
        }
      }

      if (pathname.endsWith("/rpc/aktifkan_kontrak")) {
        rpcAktifkanDipanggil = true;
        kontrakDb[0] = { ...kontrakDb[0], status: "aktif" };
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(null),
        });
      }

      if (pathname.endsWith("/pemeriksaan")) {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([]),
          });
        }
        if (method === "POST") {
          // Simulasi gagal menyimpan riwayat ke Supabase
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "Gagal simpan riwayat" }),
          });
        }
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.goto(`/proyek/${proyekId}/kontrak`);
    await expect(page.getByTestId("editor-kontrak")).toBeVisible();

    // Tandai kota sebagai data pribadi lalu simpan -> payload PATCH tidak boleh mengirim nilai_sah kota
    await page.getByTestId("aturan-pribadi-kota").check();
    await page.getByTestId("tombol-buka-aktifkan").click({ timeout: 120_000 });
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();

    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Aktif (terkunci, baca saja)",
    );
    expect(rpcAktifkanDipanggil).toBe(true);
    expect(payloadPatchKontrak).not.toBeNull();
    expect(JSON.stringify(payloadPatchKontrak)).not.toContain("Bandung");

    // Periksa pelanggan_baru_bermasalah.csv tanpa berhenti -> uji batal dulu, lalu periksa ulang sampai hasil tampil meski POST pemeriksaan 500
    await page.getByTestId("abaikan-kolom-berhenti").check();

    // Reload agar mesin Python belum dimuat sehingga tombol batal muncul jelas saat pemeriksaan dimulai
    await page.reload();
    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Aktif (terkunci, baca saja)",
    );
    await page.getByTestId("abaikan-kolom-berhenti").check();
    await page
      .getByTestId("input-periksa-file-baru")
      .setInputFiles(JALUR_BERMASALAH_CSV);
    await expect(page.getByTestId("tombol-batal-periksa")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("tombol-batal-periksa").click();
    await expect(page.getByTestId("info-kontrak")).toContainText("dibatalkan", {
      timeout: 10_000,
    });

    // Jalankan pemeriksaan ulang setelah dibatalkan -> POST pemeriksaan 500, tetapi hasil TETAP tampil dengan peringatan
    await page
      .getByTestId("input-periksa-file-baru")
      .setInputFiles(JALUR_BERMASALAH_CSV);

    await expect(page.getByTestId("pita-status-badge")).toHaveText("Ditolak", {
      timeout: 120_000,
    });
    await expect(page.getByTestId("peringatan-riwayat-gagal")).toContainText(
      "riwayat belum tersimpan",
    );
    await expect(
      page.getByTestId("temuan-item-id_pelanggan-unik"),
    ).toContainText("2, 11");
    await expect(
      page.getByTestId("temuan-item-paket-nilai_sah"),
    ).toContainText("5");
    await expect(page.getByTestId("temuan-item-lama_bulan-min")).toContainText(
      "9",
    );
  });
});
