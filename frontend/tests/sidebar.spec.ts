import { expect, test } from "@playwright/test";

const SEMUA_MENU = [
  "Daftar proyek",
  "Beranda",
  "Data",
  "Kontrak data",
  "Bersihkan",
  "Jelajahi",
  "Tanya data",
  "Latih model",
  "Periksa label",
  "Klaster",
  "Prediksi",
  "Unduh",
  "Kunci API",
  "Pengaturan",
];

const RUTE_KERANGKA = [
  { path: "/", judul: "Mulai kerja data" },
  { path: "/proyek", judul: "Daftar proyek" },
  { path: "/proyek/awal", judul: "Beranda proyek" },
  { path: "/proyek/awal/data", judul: "Data" },
  { path: "/proyek/awal/kontrak", judul: "Kontrak data" },
  { path: "/proyek/awal/bersihkan", judul: "Bersihkan" },
  { path: "/proyek/awal/jelajahi", judul: "Jelajahi" },
  { path: "/proyek/awal/tanya", judul: "Tanya data" },
  { path: "/proyek/awal/model", judul: "Latih model" },
  { path: "/proyek/awal/label", judul: "Periksa label" },
  { path: "/proyek/awal/klaster", judul: "Klaster" },
  { path: "/proyek/awal/prediksi", judul: "Prediksi" },
  { path: "/proyek/awal/unduh", judul: "Unduh" },
  { path: "/kunci-api", judul: "Kunci API" },
  { path: "/pengaturan", judul: "Pengaturan" },
];

test.describe("Kerangka sidebar dan token desain", () => {
  test("sidebar benar di lebar 1320 px, token warna sesuai, dan navigasi berjalan", async ({
    page,
  }) => {
    const galatHalaman: string[] = [];
    page.on("pageerror", (err) => galatHalaman.push(err.message));

    await page.setViewportSize({ width: 1320, height: 800 });
    const respon = await page.goto("/");
    expect(respon?.status()).toBe(200);

    const header = respon?.headers() ?? {};
    expect(header["content-security-policy-report-only"]).toContain(
      "default-src 'self'",
    );
    expect(header["x-content-type-options"]).toBe("nosniff");

    const sidebar = page.getByRole("navigation", { name: "Menu utama" });
    await expect(sidebar).toBeVisible();

    const tombolMenu = page.getByRole("button", { name: "Buka menu" });
    await expect(tombolMenu).toBeHidden();

    const kotakSidebar = await sidebar.boundingBox();
    expect(kotakSidebar).not.toBeNull();
    expect(kotakSidebar!.x).toBe(0);
    expect(kotakSidebar!.width).toBeGreaterThanOrEqual(220);
    expect(kotakSidebar!.width).toBeLessThanOrEqual(228);

    for (const label of SEMUA_MENU) {
      await expect(
        sidebar.getByRole("link", { name: label, exact: true }),
      ).toBeVisible();
    }

    // Kotak akun / tombol Masuk di bawah sidebar harus terlihat di layar tanpa perlu menggulir.
    const kotakAkun = await page
      .getByTestId("sidebar-kotak-akun")
      .boundingBox();
    expect(kotakAkun).not.toBeNull();
    expect(kotakAkun!.y + kotakAkun!.height).toBeLessThanOrEqual(800);

    const gaya = await page.evaluate(() => ({
      bahasa: document.documentElement.lang,
      latarBody: getComputedStyle(document.body).backgroundColor,
      latarMain: getComputedStyle(document.querySelector("main")!).backgroundColor,
      overflowHorizontal:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }));

    expect(gaya.bahasa).toBe("id");
    expect(gaya.latarBody).toBe("rgb(8, 9, 8)");
    expect(gaya.latarMain).toBe("rgb(16, 17, 16)");
    expect(gaya.overflowHorizontal).toBe(false);

    await sidebar.getByRole("link", { name: "Kontrak data" }).click();
    await expect(page).toHaveURL("/proyek/awal/kontrak");
    await expect(
      page.getByRole("heading", { level: 1, name: "Kontrak data" }),
    ).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Kontrak data" }),
    ).toHaveAttribute("aria-current", "page");

    await sidebar.getByRole("link", { name: "Kunci API" }).click();
    await expect(page).toHaveURL("/kunci-api");
    await expect(
      sidebar.getByRole("link", { name: "Kunci API" }),
    ).toHaveAttribute("aria-current", "page");

    expect(galatHalaman).toEqual([]);
  });

  test("sidebar benar di lebar 390 px: tersembunyi awal, bisa dibuka dan ditutup", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const sidebar = page.getByRole("navigation", { name: "Menu utama" });
    const tombolMenu = page.getByRole("button", { name: "Buka menu" });

    await expect(tombolMenu).toBeVisible();
    await expect(tombolMenu).toHaveAttribute("aria-expanded", "false");
    await expect(sidebar).not.toBeVisible();

    const overflowAwal = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflowAwal).toBe(false);

    await tombolMenu.click();
    await expect(sidebar).toBeVisible();
    await expect(tombolMenu).toHaveAttribute("aria-expanded", "true");

    await expect
      .poll(async () => {
        const kotak = await sidebar.boundingBox();
        return kotak ? Math.round(kotak.x) : -1;
      })
      .toBe(0);

    const kotakSidebar = await sidebar.boundingBox();
    expect(kotakSidebar).not.toBeNull();
    expect(kotakSidebar!.width).toBeLessThanOrEqual(390);

    await page.keyboard.press("Escape");
    await expect(sidebar).not.toBeVisible();
    await expect(tombolMenu).toHaveAttribute("aria-expanded", "false");

    await tombolMenu.click();
    await expect(sidebar).toBeVisible();
    await sidebar.getByRole("link", { name: "Data", exact: true }).click();
    await expect(page).toHaveURL("/proyek/awal/data");
    await expect(
      page.getByRole("heading", { level: 1, name: "Data" }),
    ).toBeVisible();
    await expect(sidebar).not.toBeVisible();
  });

  test("navigasi keyboard dengan Tab dan Enter pada sidebar tanpa memuat Pyodide", async ({
    page,
  }) => {
    const permintaanCdn: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("cdn.jsdelivr.net")) {
        permintaanCdn.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1320, height: 800 });
    await page.goto("/");

    const sidebar = page.getByRole("navigation", { name: "Menu utama" });
    const tautanMerek = sidebar.getByRole("link", {
      name: "RacikData",
      exact: true,
    });
    const tautanDaftar = sidebar.getByRole("link", {
      name: "Daftar proyek",
      exact: true,
    });
    const tautanBeranda = sidebar.getByRole("link", {
      name: "Beranda",
      exact: true,
    });
    const tautanData = sidebar.getByRole("link", { name: "Data", exact: true });
    const tautanKontrak = sidebar.getByRole("link", {
      name: "Kontrak data",
      exact: true,
    });

    await page.keyboard.press("Tab");
    await expect(tautanMerek).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(tautanDaftar).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(tautanBeranda).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(tautanData).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(tautanKontrak).toBeFocused();

    const gayaFokus = await tautanKontrak.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
      };
    });
    expect(gayaFokus.outlineStyle).not.toBe("none");
    expect(gayaFokus.outlineWidth).not.toBe("0px");

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/proyek/awal/kontrak");
    await expect(
      page.getByRole("heading", { level: 1, name: "Kontrak data" }),
    ).toBeVisible();
    await expect(tautanKontrak).toHaveAttribute("aria-current", "page");

    expect(permintaanCdn).toEqual([]);
  });

  test("semua rute kerangka terbuka dengan status 200 dan judul sesuai", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1320, height: 800 });
    for (const rute of RUTE_KERANGKA) {
      const respon = await page.goto(rute.path);
      expect(respon?.status(), `Status untuk ${rute.path}`).toBe(200);
      await expect(
        page.getByRole("heading", { level: 1, name: rute.judul }),
      ).toBeVisible();
    }
  });
});
