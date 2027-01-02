import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { expect, test } from "@playwright/test";

const JALUR_PELANGGAN_CSV = path.resolve(
  __dirname,
  "..",
  "..",
  "contoh-data",
  "pelanggan.csv",
);

function cariPortKosong(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const alamat = server.address();
      if (!alamat || typeof alamat === "string") {
        server.close();
        reject(new Error("Gagal memperoleh port kosong."));
        return;
      }
      const { port } = alamat;
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(port);
      });
    });
  });
}

function matikanProses(proses: ReturnType<typeof spawn>): Promise<void> {
  return new Promise((resolve) => {
    if (proses.exitCode !== null || proses.killed) {
      resolve();
      return;
    }
    proses.once("exit", () => resolve());
    proses.kill();
    setTimeout(() => {
      if (proses.exitCode === null) {
        proses.kill("SIGKILL");
      }
      resolve();
    }, 3_000);
  });
}

test.describe("Mesin Pyodide di browser", () => {
  test("halaman /dev/uji-mesin membalas 404 di mode produksi tanpa AKTIFKAN_HALAMAN_UJI", async () => {
    const port = await cariPortKosong();
    const envBersih: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "production",
    };
    delete envBersih.AKTIFKAN_HALAMAN_UJI;

    const proses = spawn(
      process.execPath,
      [
        path.resolve(
          __dirname,
          "..",
          "node_modules",
          "next",
          "dist",
          "bin",
          "next",
        ),
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: path.resolve(__dirname, ".."),
        env: envBersih,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    try {
      await new Promise<void>((resolve, reject) => {
        let logOutput = "";
        const timer = setTimeout(() => {
          reject(
            new Error(
              `Server produksi di port ${port} tidak siap tepat waktu. Log:\n${logOutput}`,
            ),
          );
        }, 30_000);

        const cekSiap = (potongan: Buffer) => {
          logOutput += potongan.toString("utf8");
          if (logOutput.includes("Ready in")) {
            clearTimeout(timer);
            resolve();
          }
        };

        proses.stdout?.on("data", cekSiap);
        proses.stderr?.on("data", cekSiap);
        proses.once("exit", (kode) => {
          clearTimeout(timer);
          reject(
            new Error(
              `Server produksi di port ${port} berhenti dini (kode ${kode}). Log:\n${logOutput}`,
            ),
          );
        });
      });

      expect(proses.exitCode).toBeNull();

      const responUtama = await fetch(`http://127.0.0.1:${port}/`);
      expect(responUtama.status).toBe(200);
      expect(await responUtama.text()).toContain("RacikData");

      const respon = await fetch(`http://127.0.0.1:${port}/dev/uji-mesin`);
      expect(respon.status).toBe(404);
    } finally {
      await matikanProses(proses);
    }
  });

  test("memuat Pyodide 314.0.8, cek versi persis, melatih pelanggan.csv, dan uji batal", async ({
    page,
  }) => {
    test.setTimeout(240_000);

    const urlPermintaan: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (
        url.includes("/mesin-worker.mjs") ||
        url.includes("/racik-mesin.json")
      ) {
        urlPermintaan.push(url);
      }
    });

    await page.setViewportSize({ width: 1320, height: 900 });
    await page.goto("/dev/uji-mesin");

    await expect(
      page.getByRole("heading", { level: 1, name: "Uji mesin browser" }),
    ).toBeVisible();

    await page.getByTestId("input-csv").setInputFiles(JALUR_PELANGGAN_CSV);
    await expect(page.getByTestId("nama-berkas")).toHaveText("pelanggan.csv");

    await page.getByTestId("tombol-muat").click();
    await expect(page.getByTestId("versi-pyodide")).toBeVisible({
      timeout: 180_000,
    });

    await expect(page.getByTestId("versi-pyodide")).toHaveText("314.0.8");
    await expect(page.getByTestId("versi-pandas")).toHaveText("3.0.2");
    await expect(page.getByTestId("versi-sklearn")).toHaveText("1.8.0");
    await expect(page.getByTestId("versi-joblib")).toHaveText("1.5.3");
    await expect(page.getByTestId("versi-racik-mesin")).toHaveText("0.1.3");

    const versiRacikMesin = await page
      .getByTestId("versi-racik-mesin")
      .textContent();

    expect(
      urlPermintaan.some((u) => /\/mesin-worker\.mjs\?v=[a-f0-9]{12}/.test(u)),
    ).toBe(true);
    expect(
      urlPermintaan.some((u) => /\/racik-mesin\.json\?v=[a-f0-9]{12}/.test(u)),
    ).toBe(true);

    const waktuMuatMs = Number(
      await page.getByTestId("waktu-muat").textContent(),
    );
    expect(waktuMuatMs).toBeGreaterThan(0);

    // Uji terapkanResep mengembalikan galat jelas belum tersedia.
    await page.getByTestId("tombol-resep").click();
    await expect(page.getByTestId("galat-kode")).toHaveText("belum_tersedia");
    await expect(page.getByTestId("galat-pesan")).toContainText(
      "belum tersedia",
    );

    // Latih data contoh dengan 6 algoritma klasifikasi, 5 lipatan, porsi uji 0,2.
    await page.getByTestId("tombol-latih").click();
    await expect(page.getByTestId("hasil-pemenang")).toBeVisible({
      timeout: 120_000,
    });

    const pemenang = await page.getByTestId("hasil-pemenang").textContent();
    const f1Uji = Number(await page.getByTestId("hasil-f1-uji").textContent());
    const f1Dasar = Number(
      await page.getByTestId("hasil-f1-dasar").textContent(),
    );

    expect(pemenang).toBe("logistic_regression");
    expect(Math.abs(f1Uji - 0.828)).toBeLessThanOrEqual(0.01);

    const barisPapan = await page
      .locator('[data-testid="tabel-papan"] tbody tr')
      .evaluateAll((rows) =>
        rows.map((tr) =>
          Array.from(tr.querySelectorAll("td")).map(
            (td) => td.textContent?.trim() ?? "",
          ),
        ),
      );
    expect(barisPapan.length).toBe(7);

    // Uji pembatalan saat progres training benar-benar muncul, plus pekerjaan antre ikut ditolak.
    await page.getByTestId("tombol-latih").click();
    await page.getByTestId("tombol-antre-profil").click();
    await expect(page.getByTestId("progres-latih")).toBeVisible({
      timeout: 30_000,
    });

    await page.getByTestId("tombol-batal").click();
    await expect(page.getByTestId("status-mesin")).toHaveText("dibatalkan", {
      timeout: 5_000,
    });
    await expect(page.getByTestId("status-antrean")).toHaveText("dibatalkan", {
      timeout: 5_000,
    });

    const waktuBatalMs = Number(
      await page.getByTestId("waktu-batal").textContent(),
    );
    expect(waktuBatalMs).toBeLessThan(1000);

    // Setelah batal(), worker baru memuat ulang Pyodide, membaca ulang CSV, dan menyelesaikan pekerjaan baru.
    await page.getByTestId("tombol-profil").click();
    await expect(page.getByTestId("hasil-profil")).toHaveText(
      "1200 baris, 9 kolom",
      { timeout: 120_000 },
    );

    console.log(
      `[HASIL_MESIN] waktu_muat_ms=${waktuMuatMs} versi_racik_mesin=${versiRacikMesin} pemenang=${pemenang} f1_uji=${f1Uji.toFixed(6)} f1_dasar=${f1Dasar.toFixed(6)} waktu_batal_ms=${waktuBatalMs} papan=${JSON.stringify(barisPapan)}`,
    );
  });
});
