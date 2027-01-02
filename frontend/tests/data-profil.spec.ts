import { expect, test } from "@playwright/test";

const TIPE_RESMI = [
  "teks",
  "bilangan_bulat",
  "desimal",
  "tanggal",
  "boolean",
  "kategori",
];

test.describe("Tahap 2: Data, profil, versi, dan IndexedDB", () => {
  test("alur lengkap: data contoh, koreksi tipe, muat ulang, titik koma & desimal koma, input manual, file rusak & >10MB, 390px, dan hapus data", async ({
    page,
  }) => {
    test.setTimeout(240_000);

    await page.setViewportSize({ width: 1320, height: 900 });
    await page.goto("/proyek/uji-t2/data");

    await expect(
      page.getByRole("heading", { level: 1, name: "Data" }),
    ).toBeVisible();
    await expect(page.getByTestId("keadaan-kosong-data")).toBeVisible();

    // 1. Mode coba tanpa akun: satu tombol memuat contoh-data/pelanggan.csv
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200", {
      timeout: 180_000,
    });
    await expect(page.getByTestId("stat-kolom")).toHaveText("9");
    await expect(page.getByTestId("stat-kosong")).toHaveText("60");
    await expect(page.getByTestId("stat-duplikat")).toHaveText("0");

    // Status lokasi wajib menyebut "Tersimpan di browser ini" dan risiko hapus data browser
    await expect(page.getByTestId("status-lokasi")).toContainText(
      "Tersimpan di browser ini",
    );
    await expect(page.getByTestId("status-lokasi")).toContainText(
      "Data bisa hilang jika data browser dihapus",
    );

    const shaV1 = await page
      .getByTestId("versi-item-1")
      .getAttribute("data-sha256");
    expect(shaV1).toMatch(/^[a-f0-9]{64}$/);

    // Klik data contoh lagi tidak boleh membuat versi kembar
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("info-pesan-data")).toContainText(
      "Tidak membuat versi kembar",
    );
    await expect(page.getByTestId("versi-item-2")).toHaveCount(0);

    // 2. Koreksi tipe hanya menawarkan 6 tipe dari mesin dan belum mengubah isi data
    await expect(page.getByTestId("panel-profil-kolom")).toContainText(
      "belum mengubah isi data",
    );
    const opsiTipe = await page
      .locator('[data-testid="pilih-tipe-paket"] option')
      .evaluateAll((els) => els.map((o) => (o as HTMLOptionElement).value));
    expect(opsiTipe).toEqual(TIPE_RESMI);

    await page.getByTestId("pilih-tipe-paket").selectOption("teks");
    await expect(page.getByTestId("tanda-koreksi-paket")).toBeVisible();
    expect(
      await page.getByTestId("versi-item-1").getAttribute("data-sha256"),
    ).toBe(shaV1);

    // 3. Muat ulang halaman tidak menghilangkan data, koreksi tipe tetap ada, dan worker memuat ulang versi aktif
    await page.reload();
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200", {
      timeout: 30_000,
    });
    await expect(page.getByTestId("pilih-tipe-paket")).toHaveValue("teks");
    await expect(page.getByTestId("tanda-koreksi-paket")).toBeVisible();
    await expect(page.getByTestId("versi-item-1")).toContainText(
      "Aktif dan siap di mesin",
      { timeout: 120_000 },
    );

    // 4. CSV titik koma, desimal koma, angka nol di depan (081234567890, 007), pratinjau batal vs simpan
    const csvKoma =
      "hp;kode;nilai;kosong_kode\n081234567890;007;1,5;\n081299998888;008;2,75;009\n";
    await page.getByTestId("pilih-desimal").selectOption(",");
    await page.getByTestId("input-unggah-csv").setInputFiles({
      name: "transaksi_koma.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvKoma, "utf8"),
    });

    // Pratinjau muncul tetapi belum mengganti versi aktif
    await expect(page.getByTestId("panel-pratinjau-tertunda")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("versi-aktif-info")).toContainText(
      "Versi 1 (pelanggan.csv)",
    );

    // Batal pratinjau kembali ke versi sebelumnya
    await page.getByTestId("tombol-batal-pratinjau").click();
    await expect(page.getByTestId("panel-pratinjau-tertunda")).toHaveCount(0);
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200");
    await expect(page.getByTestId("versi-item-1")).toContainText(
      "Aktif dan siap di mesin",
      { timeout: 30_000 },
    );

    // Unggah lagi dan simpan sebagai Versi 2
    await page.getByTestId("input-unggah-csv").setInputFiles({
      name: "transaksi_koma.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvKoma, "utf8"),
    });
    await expect(page.getByTestId("panel-pratinjau-tertunda")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("tombol-simpan-versi").click();

    await expect(page.getByTestId("versi-item-2")).toBeVisible();
    await expect(page.getByTestId("stat-baris")).toHaveText("2");
    await expect(page.getByTestId("pilih-tipe-nilai")).toHaveValue("desimal");
    await expect(page.getByTestId("panel-pratinjau-aktif")).toContainText(
      "081234567890",
    );
    await expect(page.getByTestId("panel-pratinjau-aktif")).toContainText(
      "007",
    );
    await expect(page.getByTestId("panel-pratinjau-aktif")).toContainText(
      "kosong",
    );

    // Data asli Versi 1 tetap utuh dengan SHA-256 sama, dan pindah versi memuat ulang worker
    expect(
      await page.getByTestId("versi-item-1").getAttribute("data-sha256"),
    ).toBe(shaV1);

    await page.getByTestId("versi-item-1").click();
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200", {
      timeout: 30_000,
    });
    await expect(page.getByTestId("versi-item-1")).toContainText(
      "Aktif dan siap di mesin",
    );

    await page.getByTestId("versi-item-2").click();
    await expect(page.getByTestId("stat-baris")).toHaveText("2", {
      timeout: 30_000,
    });
    await expect(page.getByTestId("pilih-tipe-nilai")).toHaveValue("desimal");

    // 5. Input manual: koma, titik koma, tanda kutip, baris baru, dan HTML <b>tes</b>
    await page.getByTestId("tombol-mode-manual").click();
    await expect(page.getByTestId("panel-input-manual")).toBeVisible();
    await page.getByTestId("manual-nama-file").fill("catatan_manual.csv");
    await page.getByTestId("manual-kolom-0").fill("catatan");
    await page.getByTestId("manual-kolom-1").fill("keterangan");

    await page.getByTestId("manual-sel-0-0").fill('koma, titik; "kutip"');
    await page.getByTestId("manual-sel-0-1").fill("baris satu\nbaris dua");
    await page.getByTestId("manual-sel-1-0").fill("<b>tes</b>");
    await page.getByTestId("manual-sel-1-1").fill("teks biasa");

    await page.getByTestId("manual-pratinjau").click();
    await expect(page.getByTestId("panel-pratinjau-tertunda")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("tombol-simpan-versi").click();

    await expect(page.getByTestId("versi-item-3")).toBeVisible();
    const tabelAktif = page.getByTestId("panel-pratinjau-aktif");
    await expect(tabelAktif).toContainText('koma, titik; "kutip"');
    await expect(tabelAktif).toContainText("baris satu");
    await expect(tabelAktif).toContainText("baris dua");
    await expect(tabelAktif).toContainText("<b>tes</b>");
    await expect(tabelAktif.locator("b")).toHaveCount(0);

    // 6. File rusak ditolak dengan DataTidakSah
    await page.getByTestId("pilih-desimal").selectOption(".");
    await page.getByTestId("input-unggah-csv").setInputFiles({
      name: "rusak_kolom_berlebih.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("a,b\n1,2,\n3,4,\n", "utf8"),
    });
    await expect(page.getByTestId("galat-aksi-data")).toContainText(
      "kolom lebih banyak dari judulnya",
      { timeout: 20_000 },
    );

    // 7. File di atas 10 MB ditolak dari File.size sebelum dibaca
    const bufferBesar = Buffer.alloc(10 * 1024 * 1024 + 1024, "a");
    await page.getByTestId("input-unggah-csv").setInputFiles({
      name: "terlalu_besar.csv",
      mimeType: "text/csv",
      buffer: bufferBesar,
    });
    await expect(page.getByTestId("galat-aksi-data")).toContainText(
      "melebihi batas 10 MB",
    );

    // 8. Layar 390 px: tabel lebar hanya bergeser di dalam panelnya, tanpa overflow halaman
    await page.getByTestId("versi-item-1").click();
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200", {
      timeout: 30_000,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const cek390 = await page.evaluate(() => {
      const regionTabel = document.querySelector(
        '[aria-label="Tabel pratinjau data aktif"]',
      ) as HTMLElement | null;
      return {
        overflowHalaman:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        regionFocusable: regionTabel?.tabIndex === 0,
        tabelLebarScrollDiDalam: regionTabel
          ? regionTabel.scrollWidth > regionTabel.clientWidth
          : false,
      };
    });
    expect(cek390.overflowHalaman).toBe(false);
    expect(cek390.regionFocusable).toBe(true);
    expect(cek390.tabelLebarScrollDiDalam).toBe(true);

    // 9. Hapus data lokal membersihkan IndexedDB dan tetap kosong setelah reload
    await page.setViewportSize({ width: 1320, height: 900 });
    await page.getByTestId("tombol-hapus-data").click();
    await page.getByTestId("tombol-konfirmasi-hapus").click();
    await expect(page.getByTestId("keadaan-kosong-data")).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("keadaan-kosong-data")).toBeVisible();
  });

  test("gagal memuat Pyodide menampilkan pesan jelas dan tombol Coba lagi", async ({
    page,
  }) => {
    test.setTimeout(180_000);

    let blokirCdn = true;
    await page.route("https://cdn.jsdelivr.net/**", (route) => {
      if (blokirCdn) {
        return route.abort("failed");
      }
      return route.continue();
    });

    await page.goto("/proyek/uji-gagal-muat/data");
    await page.getByTestId("tombol-data-contoh").click();

    await expect(page.getByTestId("panel-galat-mesin")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("tombol-coba-lagi-mesin")).toBeVisible();

    // Izinkan jaringan lagi lalu klik Coba lagi
    blokirCdn = false;
    await page.getByTestId("tombol-coba-lagi-mesin").click();
    await expect(page.getByTestId("stat-baris")).toHaveText("1.200", {
      timeout: 180_000,
    });
  });

  test("IndexedDB penuh atau diblokir menampilkan pesan jelas dan tidak mengklaim tersimpan", async ({
    page,
  }) => {
    test.setTimeout(180_000);

    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", {
        configurable: true,
        get() {
          return {
            open() {
              const req: Record<string, unknown> = {
                error: new DOMException(
                  "Penyimpanan penuh",
                  "QuotaExceededError",
                ),
                onsuccess: null,
                onerror: null,
                onupgradeneeded: null,
                onblocked: null,
              };
              setTimeout(() => {
                if (typeof req.onerror === "function") {
                  (req.onerror as () => void)();
                }
              }, 0);
              return req;
            },
          };
        },
      });
    });

    await page.goto("/proyek/uji-idb-penuh/data");
    await expect(page.getByTestId("galat-penyimpanan")).toContainText(
      "Penyimpanan browser penuh",
    );
    await expect(page.getByTestId("status-lokasi")).not.toContainText(
      "Tersimpan di browser ini",
    );

    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("panel-pratinjau-tertunda")).toBeVisible({
      timeout: 180_000,
    });
    await expect(page.getByTestId("galat-penyimpanan")).toContainText(
      "Penyimpanan browser penuh",
    );
    await expect(page.getByTestId("status-lokasi")).not.toContainText(
      "Tersimpan di browser ini",
    );
  });
});
