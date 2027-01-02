const POLA_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function adalahUuid(nilai: string): boolean {
  return POLA_UUID.test(nilai);
}

export function sanitasiTujuan(
  mentah: string | null | undefined,
  bawaan = "/proyek",
): string {
  if (!mentah) {
    return bawaan;
  }

  const bersih = mentah.trim();
  if (!bersih.startsWith("/")) {
    return bawaan;
  }

  // Tolak protocol-relative (//contoh.com), backslash (/\contoh.com), dan karakter kontrol.
  if (
    bersih.startsWith("//") ||
    bersih.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(bersih)
  ) {
    return bawaan;
  }

  try {
    const parsed = new URL(bersih, "https://racikdata.lokal");
    if (parsed.origin !== "https://racikdata.lokal") {
      return bawaan;
    }
    if (
      parsed.pathname === "/masuk" ||
      parsed.pathname.startsWith("/auth/callback")
    ) {
      return bawaan;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return bawaan;
  }
}
