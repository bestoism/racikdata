import type {
  BidangFormPrediksi,
  InfoKartuModel,
  KontrakData,
} from "@/lib/mesin/tipe";
import { labelStatusKontrakEksperimen } from "@/lib/model/penjelasan";
import {
  hitungSha256,
  type EksperimenRekaman,
  type KontrakRekaman,
  type ModelLokalRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";

export async function verifikasiSha256Model(
  model: ModelLokalRekaman,
): Promise<{ sah: true; sha256: string } | { sah: false; pesan: string }> {
  if (!model.sha256 || !/^[0-9a-f]{64}$/.test(model.sha256)) {
    return {
      sah: false,
      pesan:
        "Model lama ini tidak memiliki sidik SHA-256. Silakan latih ulang model di browser ini agar integritas berkas bisa diperiksa sebelum dimuat.",
    };
  }
  const aktual = await hitungSha256(model.bytes);
  if (aktual !== model.sha256) {
    return {
      sah: false,
      pesan:
        "Berkas model di browser ini rusak atau telah berubah sejak dibuat (sidik SHA-256 tidak cocok). Pemuatan dibatalkan; silakan latih ulang model.",
    };
  }
  return { sah: true, sha256: aktual };
}

export function cariKontrakEksperimen(
  eksperimen: EksperimenRekaman,
  daftarKontrak: KontrakRekaman[],
): {
  kontrak: KontrakRekaman | null;
  tercatatTapiHilang: boolean;
} {
  const punyaCatatanKontrak = Boolean(
    eksperimen.kontrakId || (eksperimen.kontrakNama && eksperimen.kontrakVersi),
  );
  if (!punyaCatatanKontrak) {
    return { kontrak: null, tercatatTapiHilang: false };
  }

  if (eksperimen.kontrakId) {
    const cocokId = daftarKontrak.find((k) => k.id === eksperimen.kontrakId);
    if (cocokId) {
      return { kontrak: cocokId, tercatatTapiHilang: false };
    }
  }

  if (eksperimen.kontrakNama && eksperimen.kontrakVersi) {
    const cocokNamaVersi = daftarKontrak.find(
      (k) =>
        k.nama === eksperimen.kontrakNama &&
        k.versi === eksperimen.kontrakVersi,
    );
    if (cocokNamaVersi) {
      return { kontrak: cocokNamaVersi, tercatatTapiHilang: false };
    }
  }

  // Jangan diam-diam memakai kontrak aktif jika kontrak yang tercatat tidak ditemukan.
  return { kontrak: null, tercatatTapiHilang: true };
}

export function ambilDesimalEksperimen(
  eksperimen: EksperimenRekaman,
  daftarVersi: VersiDataset[],
): "." | "," {
  if (eksperimen.datasetDesimal === "," || eksperimen.datasetDesimal === ".") {
    return eksperimen.datasetDesimal;
  }
  const versiCocok = daftarVersi.find(
    (v) =>
      v.id === eksperimen.datasetId ||
      (eksperimen.datasetCloudId &&
        v.datasetCloudId === eksperimen.datasetCloudId) ||
      v.sha256 === eksperimen.datasetSha256,
  );
  return versiCocok?.desimal ?? ".";
}

export function buatKontrakSatuBaris(
  kontrak: KontrakData,
  fitur: string[],
): KontrakData {
  const setFitur = new Set(fitur);
  return {
    ...kontrak,
    tabel: { min_baris: 0 },
    kolom: kontrak.kolom
      .filter((k) => setFitur.has(k.nama))
      .map((k) => ({ ...k, unik: false })),
  };
}

export function hitungNilaiBawaanAngka(
  bidang: Extract<BidangFormPrediksi, { jenis: "angka" }>,
  kontrak: KontrakData | null,
): number {
  const aturan = kontrak?.kolom.find((k) => k.nama === bidang.nama);
  if (aturan?.tipe === "bilangan_bulat") {
    return Math.round(bidang.bawaan);
  }
  return bidang.bawaan;
}

export function parseInputAngkaForm(teks: string): number | string | null {
  const bersih = teks.trim();
  if (!bersih) {
    return null;
  }
  // Terima koma sebagai tanda desimal untuk input satu baris.
  const dinormalisasi = bersih.includes(",") && !bersih.includes(".")
    ? bersih.replace(",", ".")
    : bersih;
  const angka = Number(dinormalisasi);
  if (Number.isFinite(angka)) {
    return angka;
  }
  // Biarkan string tak sah diteruskan agar kontrak/model menolak dengan pesan jelas.
  return bersih;
}

export function bersihkanNamaFileUnduh(nama: string, fallback: string): string {
  const slug = nama
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || fallback;
}

export function unduhBlobAman(blob: Blob, namaFile: string): void {
  const url = URL.createObjectURL(blob);
  const tautan = document.createElement("a");
  tautan.href = url;
  tautan.download = namaFile;
  document.body.appendChild(tautan);
  tautan.click();
  tautan.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1_000);
}

export function unduhCsvDenganBom(csvTeks: string, namaFile: string): void {
  const isi = csvTeks.startsWith("\uFEFF") ? csvTeks : `\uFEFF${csvTeks}`;
  const blob = new Blob([isi], { type: "text/csv;charset=utf-8" });
  unduhBlobAman(blob, namaFile);
}

const NAMA_TERPAKAI_PAKET = new Set([
  "BACA_DULU.txt",
  "kartu_model.html",
  "eksperimen.ipynb",
  "model.joblib",
  "prediksi.py",
  "requirements.txt",
]);

export function namaFileDataUntukPaket(namaAsli: string): string {
  const segmen = namaAsli.replace(/\\/g, "/").split("/").pop() ?? "";
  let bersih = segmen.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "");
  if (!bersih) {
    bersih = "data.csv";
  }
  if (!bersih.toLowerCase().endsWith(".csv")) {
    bersih = `${bersih}.csv`;
  }
  if (NAMA_TERPAKAI_PAKET.has(bersih)) {
    bersih = `data_${bersih}`;
  }
  return bersih;
}

export function buatInfoKartuModel(
  eksperimen: EksperimenRekaman,
  versiMesinSekarang: string,
): InfoKartuModel {
  const bedaVersi =
    Boolean(versiMesinSekarang) &&
    eksperimen.versiMesin !== versiMesinSekarang;
  const namaKartu = bedaVersi
    ? `${eksperimen.nama} (mesin v${eksperimen.versiMesin}, diekspor v${versiMesinSekarang})`
    : eksperimen.nama;

  const kontrakTeks =
    eksperimen.kontrakNama && eksperimen.kontrakVersi
      ? `${eksperimen.kontrakNama} ${eksperimen.kontrakVersi}`
      : null;

  const tanggalTeks = (() => {
    const t = new Date(eksperimen.dibuat);
    if (Number.isNaN(t.getTime())) {
      return eksperimen.dibuat;
    }
    return t.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  })();

  return {
    nama: namaKartu,
    data_nama: eksperimen.datasetNama,
    data_versi: eksperimen.datasetVersi,
    data_sha256: eksperimen.datasetSha256,
    kontrak: kontrakTeks,
    kontrak_status: labelStatusKontrakEksperimen(
      eksperimen.kontrakStatus,
    ).toLowerCase(),
    dibuat: tanggalTeks,
    kolom_bocor: [...eksperimen.kolomBocorDipakai],
  };
}
