import type { HasilLatih, TugasModel } from "@/lib/mesin/tipe";
import type {
  EksperimenRekaman,
  StatusKontrakEksperimen,
  VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import { adalahKolomPribadi } from "@/lib/resep/sanitasi";

export const BATAS_KELAS_MATRIKS = 50;
export const BATAS_BARIS_ALGORITMA_LAMBAT = 10_000;

export const ALGORITMA_LAMBAT_BESAR = new Set<string>([
  "knn",
  "svm",
  "svr",
  "naive_bayes",
]);

export const LABEL_ALGORITMA: Record<string, string> = {
  dasar: "Tebakan dasar",
  logistic_regression: "Logistic Regression",
  knn: "KNN",
  naive_bayes: "Naive Bayes",
  svm: "SVM",
  svr: "SVR",
  linear: "Linear Regression",
  ridge: "Ridge",
  lasso: "Lasso",
  decision_tree: "Decision Tree",
  random_forest: "Random Forest",
};

export function labelAlgoritma(kode: string): string {
  return LABEL_ALGORITMA[kode] ?? kode;
}

export function formatUkuranByte(byte: number): string {
  if (byte < 1024) {
    return `${byte} B`;
  }
  if (byte < 1024 * 1024) {
    return `${(byte / 1024).toFixed(1).replace(".", ",")} KB`;
  }
  return `${(byte / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
}

export function formatSkor(nilai: number, digit = 3): string {
  if (!Number.isFinite(nilai)) {
    return "-";
  }
  return nilai.toFixed(digit).replace(".", ",");
}

export function nilaiMaePositif(nilai: number): number {
  return Math.abs(Number(nilai));
}

export interface PenjelasanAturan {
  pemenangDasar: boolean;
  ringkasanUtama: string;
  butir: string[];
  peringatanMesin: string[];
  catatanBatasan: string[];
}

export function susunPenjelasanAturan(
  hasil: HasilLatih,
  opsi?: { kolomBocorDipakai?: string[] },
): PenjelasanAturan {
  const pemenangDasar = hasil.pemenang === "dasar";
  const peringkatKedua = hasil.papan.length > 1 ? hasil.papan[1] : null;
  const peringatanMesin = [...(hasil.peringatan ?? [])];
  const butir: string[] = [];

  let ringkasanUtama = "";
  if (pemenangDasar) {
    ringkasanUtama =
      "Belum ada model yang berguna. Tidak ada algoritma yang mengalahkan tebakan dasar pada validasi silang, sehingga model ini belum layak dipakai.";
  } else if (hasil.tugas === "klasifikasi") {
    const f1Uji = hasil.uji.f1_makro ?? 0;
    const f1Dasar = hasil.uji_dasar.f1_makro ?? 0;
    const selisih = f1Uji - f1Dasar;
    ringkasanUtama = `Model terbaik pada validasi silang adalah ${labelAlgoritma(hasil.pemenang)}. Di data uji (${hasil.baris.uji.toLocaleString("id-ID")} baris), F1 makro mencapai ${formatSkor(f1Uji)} dibanding tebakan dasar ${formatSkor(f1Dasar)} (lebih tinggi ${formatSkor(selisih)}).`;
  } else {
    const maeUji = nilaiMaePositif(hasil.uji.mae ?? 0);
    const maeDasar = nilaiMaePositif(hasil.uji_dasar.mae ?? 0);
    const r2Uji = hasil.uji.r2 ?? 0;
    ringkasanUtama = `Model terbaik pada validasi silang adalah ${labelAlgoritma(hasil.pemenang)}. Di data uji (${hasil.baris.uji.toLocaleString("id-ID")} baris), MAE sebesar ${formatSkor(maeUji)} satuan ${hasil.target} dibanding tebakan dasar ${formatSkor(maeDasar)} (MAE memakai satuan target dan makin kecil makin baik; R2 sebesar ${formatSkor(r2Uji)}).`;
  }

  if (!pemenangDasar && peringkatKedua && peringkatKedua.algoritma !== "dasar") {
    const selisihCv = Math.abs(
      hasil.papan[0].rata_rata - peringkatKedua.rata_rata,
    );
    const dekat =
      hasil.tugas === "klasifikasi"
        ? selisihCv <= 0.02
        : hasil.papan[0].rata_rata > 0 &&
          selisihCv / Math.abs(hasil.papan[0].rata_rata) <= 0.05;
    if (dekat) {
      butir.push(
        `${labelAlgoritma(peringkatKedua.algoritma)} punya skor validasi silang yang dekat dengan pemenang. Kamu boleh mempertimbangkan model yang lebih sederhana dan mudah dijelaskan.`,
      );
    }
  }

  if (hasil.baris.target_kosong > 0) {
    butir.push(
      `${hasil.baris.target_kosong.toLocaleString("id-ID")} baris dengan target ${hasil.target} kosong dikeluarkan sebelum pembagian data latih dan data uji.`,
    );
  }

  const fiturTeratas = hasil.penting.slice(0, 3);
  if (fiturTeratas.length > 0) {
    const daftarFitur = fiturTeratas
      .map((f) => `${f.fitur} (${formatSkor(f.nilai)})`)
      .join(", ");
    butir.push(
      `Fitur yang paling membantu tebakan model di data uji: ${daftarFitur}. Pengaruh fitur hanya menunjukkan korelasi prediksi, bukan bukti sebab akibat.`,
    );
  }

  if (opsi?.kolomBocorDipakai && opsi.kolomBocorDipakai.length > 0) {
    butir.push(
      `Perhatian: kolom yang terdeteksi berpotensi bocor tetap ikut dipakai (${opsi.kolomBocorDipakai.join(", ")}). Skor yang tinggi mungkin tidak berlaku pada data baru di lapangan.`,
    );
  }

  const catatanBatasan = [
    "Pemeriksaan kebocoran mengecek satu kolom pada satu waktu; kebocoran dari gabungan beberapa kolom tetap bisa lolos.",
    "Kolom tanggal belum bisa dipakai langsung sebagai fitur dan kolom teks panjang diperlakukan sebagai kategori.",
  ];

  return {
    pemenangDasar,
    ringkasanUtama,
    butir,
    peringatanMesin,
    catatanBatasan,
  };
}

export interface PayloadEksperimenCloud {
  id: string;
  proyek_id: string;
  dataset_id: string;
  nama: string;
  tugas: TugasModel;
  konfigurasi: Record<string, unknown>;
  hasil: Record<string, unknown>;
  versi_mesin: string;
  jalur_model: null;
}

export function buatPayloadEksperimenCloud(input: {
  eksperimen: EksperimenRekaman;
  proyekCloudId: string;
  datasetCloudId: string;
  kolomPribadiKontrak: Set<string>;
}): PayloadEksperimenCloud {
  const { eksperimen, proyekCloudId, datasetCloudId, kolomPribadiKontrak } =
    input;
  const targetPribadi = adalahKolomPribadi(
    eksperimen.target,
    kolomPribadiKontrak,
  );
  const jumlahKelas = eksperimen.hasil.kelas?.length ?? 0;
  const kelasTerlaluBanyak = jumlahKelas > BATAS_KELAS_MATRIKS;

  // Daftar izin ketat untuk konfigurasi dan hasil: tidak pernah mengirim baris data atau file model.
  const konfigurasiAman: Record<string, unknown> = {
    split: eksperimen.konfigurasi.split ?? "acak",
    porsi_uji: Number(eksperimen.konfigurasi.porsi_uji ?? 0.2),
    lipatan: Number(eksperimen.konfigurasi.lipatan ?? 5),
    buang: [...(eksperimen.konfigurasi.buang ?? [])],
    ...(eksperimen.konfigurasi.kolom_grup
      ? { kolom_grup: String(eksperimen.konfigurasi.kolom_grup) }
      : {}),
    ...(eksperimen.konfigurasi.kolom_waktu
      ? { kolom_waktu: String(eksperimen.konfigurasi.kolom_waktu) }
      : {}),
    acak: Number(eksperimen.konfigurasi.acak ?? 42),
    algoritma: [...eksperimen.algoritma],
    kolom_bocor_dipakai: [...eksperimen.kolomBocorDipakai],
    dataset_versi: Number(eksperimen.datasetVersi),
    dataset_nama: String(eksperimen.datasetNama),
    dataset_sha256: String(eksperimen.datasetSha256),
    ...(eksperimen.datasetDesimal
      ? { dataset_desimal: eksperimen.datasetDesimal }
      : {}),
    ...(eksperimen.kontrakId ? { kontrak_id: eksperimen.kontrakId } : {}),
    kontrak_nama: eksperimen.kontrakNama,
    kontrak_versi: eksperimen.kontrakVersi,
    kontrak_status: eksperimen.kontrakStatus,
    hash_mesin: String(eksperimen.hashMesin),
  };

  const hasilAman: Record<string, unknown> = {
    tugas: eksperimen.hasil.tugas,
    target: String(eksperimen.hasil.target),
    metrik: eksperimen.hasil.metrik,
    pemenang: String(eksperimen.hasil.pemenang),
    papan: eksperimen.hasil.papan.map((r) => ({
      algoritma: String(r.algoritma),
      rata_rata:
        eksperimen.hasil.tugas === "regresi"
          ? nilaiMaePositif(r.rata_rata)
          : Number(r.rata_rata),
      simpangan: Number(r.simpangan),
    })),
    uji:
      eksperimen.hasil.tugas === "regresi"
        ? {
            mae: nilaiMaePositif(eksperimen.hasil.uji.mae ?? 0),
            rmse: Number(eksperimen.hasil.uji.rmse ?? 0),
            r2: Number(eksperimen.hasil.uji.r2 ?? 0),
          }
        : {
            f1_makro: Number(eksperimen.hasil.uji.f1_makro ?? 0),
            akurasi_seimbang: Number(eksperimen.hasil.uji.akurasi_seimbang ?? 0),
            akurasi: Number(eksperimen.hasil.uji.akurasi ?? 0),
          },
    uji_dasar:
      eksperimen.hasil.tugas === "regresi"
        ? {
            mae: nilaiMaePositif(eksperimen.hasil.uji_dasar.mae ?? 0),
            rmse: Number(eksperimen.hasil.uji_dasar.rmse ?? 0),
            r2: Number(eksperimen.hasil.uji_dasar.r2 ?? 0),
          }
        : {
            f1_makro: Number(eksperimen.hasil.uji_dasar.f1_makro ?? 0),
            akurasi_seimbang: Number(
              eksperimen.hasil.uji_dasar.akurasi_seimbang ?? 0,
            ),
            akurasi: Number(eksperimen.hasil.uji_dasar.akurasi ?? 0),
          },
    baris: {
      latih: Number(eksperimen.hasil.baris.latih),
      uji: Number(eksperimen.hasil.baris.uji),
      target_kosong: Number(eksperimen.hasil.baris.target_kosong),
    },
    fitur: [...eksperimen.hasil.fitur],
    penting: eksperimen.hasil.penting.map((p) => ({
      fitur: String(p.fitur),
      nilai: Number(p.nilai),
    })),
    peringatan: [...(eksperimen.hasil.peringatan ?? [])],
  };

  if (eksperimen.hasil.tugas === "klasifikasi") {
    if (targetPribadi) {
      hasilAman.kelas_disamarkan = true;
    } else if (kelasTerlaluBanyak) {
      hasilAman.jumlah_kelas = jumlahKelas;
      hasilAman.matriks_terlalu_besar = true;
    } else {
      hasilAman.kelas = [...(eksperimen.hasil.kelas ?? [])];
      hasilAman.matriks = (eksperimen.hasil.matriks ?? []).map((baris) =>
        baris.map((v) => Number(v)),
      );
    }
  }

  return {
    id: eksperimen.id,
    proyek_id: proyekCloudId,
    dataset_id: datasetCloudId,
    nama: eksperimen.nama.trim().slice(0, 120) || `${eksperimen.target} (${eksperimen.tugas})`,
    tugas: eksperimen.tugas,
    konfigurasi: konfigurasiAman,
    hasil: hasilAman,
    versi_mesin: String(eksperimen.versiMesin),
    jalur_model: null,
  };
}

export interface HasilBandingEksperimen {
  sebandingUji: boolean;
  sebandingCv: boolean;
  alasanTidakSebanding: string[];
  fiturHanyaDiA: string[];
  fiturHanyaDiB: string[];
}

export function bandingkanDuaEksperimen(
  a: EksperimenRekaman,
  b: EksperimenRekaman,
): HasilBandingEksperimen {
  const alasanUji: string[] = [];
  const alasanCv: string[] = [];

  if (a.tugas !== b.tugas) {
    alasanUji.push(`tugas berbeda (${a.tugas} vs ${b.tugas})`);
  }
  if (a.target !== b.target) {
    alasanUji.push(`target berbeda (${a.target} vs ${b.target})`);
  }
  if (a.datasetSha256 !== b.datasetSha256) {
    alasanUji.push(
      `versi data berbeda (Versi ${a.datasetVersi} vs Versi ${b.datasetVersi})`,
    );
  }
  const splitA = a.konfigurasi.split ?? "acak";
  const splitB = b.konfigurasi.split ?? "acak";
  if (splitA !== splitB) {
    alasanUji.push(`pembagian data berbeda (${splitA} vs ${splitB})`);
  }
  if (
    Number(a.konfigurasi.porsi_uji ?? 0.2) !==
    Number(b.konfigurasi.porsi_uji ?? 0.2)
  ) {
    alasanUji.push(
      `porsi uji berbeda (${Math.round(Number(a.konfigurasi.porsi_uji ?? 0.2) * 100)}% vs ${Math.round(Number(b.konfigurasi.porsi_uji ?? 0.2) * 100)}%)`,
    );
  }
  if (
    (a.konfigurasi.kolom_grup ?? "") !== (b.konfigurasi.kolom_grup ?? "") ||
    (a.konfigurasi.kolom_waktu ?? "") !== (b.konfigurasi.kolom_waktu ?? "")
  ) {
    alasanUji.push("kolom grup atau kolom waktu berbeda");
  }
  if (a.versiMesin !== b.versiMesin) {
    alasanUji.push(
      `versi mesin berbeda (v${a.versiMesin} vs v${b.versiMesin})`,
    );
  }
  if (
    Number(a.konfigurasi.lipatan ?? 5) !== Number(b.konfigurasi.lipatan ?? 5)
  ) {
    alasanCv.push(
      `jumlah lipatan validasi silang berbeda (${a.konfigurasi.lipatan ?? 5} vs ${b.konfigurasi.lipatan ?? 5})`,
    );
  }

  const setA = new Set(a.hasil.fitur);
  const setB = new Set(b.hasil.fitur);
  const fiturHanyaDiA = a.hasil.fitur.filter((f) => !setB.has(f));
  const fiturHanyaDiB = b.hasil.fitur.filter((f) => !setA.has(f));

  return {
    sebandingUji: alasanUji.length === 0,
    sebandingCv: alasanUji.length === 0 && alasanCv.length === 0,
    alasanTidakSebanding: [...alasanUji, ...alasanCv],
    fiturHanyaDiA,
    fiturHanyaDiB,
  };
}

export function cariAkarVersiId(
  versiId: string,
  semuaVersi: VersiDataset[],
): string {
  const peta = new Map(semuaVersi.map((v) => [v.id, v]));
  let kini = versiId;
  const dikunjungi = new Set<string>();
  while (!dikunjungi.has(kini)) {
    dikunjungi.add(kini);
    const v = peta.get(kini);
    if (!v || !v.indukId || !peta.has(v.indukId)) {
      return kini;
    }
    kini = v.indukId;
  }
  return kini;
}

export function sudahPernahDinilaiDataSamaAtauTurunan(
  versi: VersiDataset | null,
  target: string,
  semuaVersi: VersiDataset[],
  riwayat: EksperimenRekaman[],
): boolean {
  if (!versi || !target) {
    return false;
  }
  const akarSekarang = cariAkarVersiId(versi.id, semuaVersi);
  const idSatuSilsilah = new Set<string>();
  const shaSatuSilsilah = new Set<string>([versi.sha256]);

  for (const v of semuaVersi) {
    if (cariAkarVersiId(v.id, semuaVersi) === akarSekarang) {
      idSatuSilsilah.add(v.id);
      if (v.datasetCloudId) {
        idSatuSilsilah.add(v.datasetCloudId);
      }
      shaSatuSilsilah.add(v.sha256);
    }
  }

  return riwayat.some(
    (e) =>
      e.target === target &&
      (idSatuSilsilah.has(e.datasetId) ||
        (e.datasetCloudId ? idSatuSilsilah.has(e.datasetCloudId) : false) ||
        shaSatuSilsilah.has(e.datasetSha256)),
  );
}

export function labelStatusKontrakEksperimen(
  status: StatusKontrakEksperimen,
): string {
  if (status === "lolos") {
    return "Lolos";
  }
  if (status === "peringatan") {
    return "Peringatan";
  }
  if (status === "ditolak") {
    return "Ditolak";
  }
  if (status === "usang") {
    return "Usang";
  }
  if (status === "belum_diperiksa") {
    return "Belum diperiksa";
  }
  return "Belum ada kontrak";
}
