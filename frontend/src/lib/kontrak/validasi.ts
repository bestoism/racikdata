import type { AturanKolom, KontrakData, TemuanKontrak } from "@/lib/mesin/tipe";

export const BATAS_PANJANG_POLA = 200;
const POLA_SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function adalahSemverSah(versi: string): boolean {
  return POLA_SEMVER.test(versi.trim());
}

export function bandingkanSemver(a: string, b: string): number {
  const ma = POLA_SEMVER.exec(a.trim());
  const mb = POLA_SEMVER.exec(b.trim());
  if (!ma || !mb) {
    return 0;
  }
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(ma[i]) - Number(mb[i]);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

export function sanitasiAturanKolom(k: AturanKolom): AturanKolom {
  const hasil: AturanKolom = {
    nama: k.nama.trim(),
    tipe: k.tipe,
    wajib: Boolean(k.wajib),
    unik: Boolean(k.unik),
    data_pribadi: Boolean(k.data_pribadi),
    tingkat: k.tingkat === "peringatan" ? "peringatan" : "tolak",
  };

  if (k.tipe === "bilangan_bulat" || k.tipe === "desimal") {
    if (typeof k.min === "number" && Number.isFinite(k.min)) {
      hasil.min = k.min;
    }
    if (typeof k.maks === "number" && Number.isFinite(k.maks)) {
      hasil.maks = k.maks;
    }
  }

  // Kolom data pribadi tidak boleh menyimpan daftar nilai sah (baik di draf maupun aktif).
  // Jangan memangkas spasi nilai yang sudah ada agar nilai persis usulan mesin (misalnya " Jawa Timur ") tetap cocok.
  if (!hasil.data_pribadi && Array.isArray(k.nilai_sah)) {
    const bersih = Array.from(
      new Set(
        k.nilai_sah
          .map((v) => String(v))
          .filter((v) => v.trim().length > 0),
      ),
    );
    if (bersih.length > 0) {
      hasil.nilai_sah = bersih;
    }
  }

  if (typeof k.pola === "string" && k.pola.length > 0) {
    hasil.pola = k.pola;
  }

  return hasil;
}

export function sanitasiKontrakUntukSimpan(kontrak: KontrakData): KontrakData {
  return {
    nama: kontrak.nama.trim() || "Kontrak data",
    versi: kontrak.versi.trim(),
    status: kontrak.status,
    tabel: {
      min_baris: Math.max(0, Math.floor(Number(kontrak.tabel?.min_baris ?? 1))),
    },
    kolom: kontrak.kolom.map(sanitasiAturanKolom),
  };
}

export function validasiStrukturKontrak(
  kontrak: KontrakData,
): {
  galatUmum: string[];
  galatKolom: Record<string, string[]>;
} {
  const galatUmum: string[] = [];
  const galatKolom: Record<string, string[]> = {};

  if (!kontrak.nama.trim()) {
    galatUmum.push("Nama kontrak wajib diisi.");
  } else if (kontrak.nama.trim().length > 120) {
    galatUmum.push("Nama kontrak maksimal 120 karakter.");
  }

  if (!adalahSemverSah(kontrak.versi)) {
    galatUmum.push("Nomor versi harus berformat angka seperti 1.0.0.");
  }

  const minBaris = kontrak.tabel?.min_baris ?? 0;
  if (!Number.isInteger(minBaris) || minBaris < 0) {
    galatUmum.push("Minimal baris harus bilangan bulat 0 atau lebih.");
  }

  if (kontrak.kolom.length === 0) {
    galatUmum.push("Kontrak harus memiliki minimal satu kolom.");
  }

  for (const k of kontrak.kolom) {
    const daftar: string[] = [];
    if (
      (k.tipe === "bilangan_bulat" || k.tipe === "desimal") &&
      k.min !== undefined &&
      k.maks !== undefined &&
      k.min > k.maks
    ) {
      daftar.push("Batas minimal tidak boleh lebih besar dari batas maksimal.");
    }
    if (k.data_pribadi && k.nilai_sah && k.nilai_sah.length > 0) {
      daftar.push("Kolom data pribadi tidak boleh memiliki daftar nilai sah.");
    }
    if (k.pola && k.pola.length > BATAS_PANJANG_POLA) {
      daftar.push(`Pola maksimal ${BATAS_PANJANG_POLA} karakter.`);
    }
    if (daftar.length > 0) {
      galatKolom[k.nama] = daftar;
    }
  }

  return { galatUmum, galatKolom };
}

export function sanitasiTemuanUntukSimpan(
  temuan: TemuanKontrak[],
): TemuanKontrak[] {
  return temuan.map((t) => ({
    kolom: t.kolom === null ? null : String(t.kolom),
    aturan: String(t.aturan),
    jumlah: Number(t.jumlah),
    contoh_baris: Array.isArray(t.contoh_baris)
      ? t.contoh_baris.slice(0, 5).map((n) => Number(n))
      : [],
    tingkat: t.tingkat === "peringatan" ? "peringatan" : "tolak",
    pesan: String(t.pesan),
  }));
}

export function ambilKolomDataPribadi(kontrak: KontrakData | null): Set<string> {
  if (!kontrak) {
    return new Set();
  }
  return new Set(
    kontrak.kolom.filter((k) => k.data_pribadi).map((k) => k.nama),
  );
}
