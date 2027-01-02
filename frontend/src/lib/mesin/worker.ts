/// <reference lib="webworker" />

import {
  BATAS_UKURAN_FILE_BYTE,
  BUNDEL_MESIN_URL,
  PYODIDE_INDEX_URL,
  PYODIDE_MODULE_URL,
} from "./konstanta";
import type {
  BalasanWorker,
  GalatWorker,
  HasilMuat,
  IsiBaca,
  KodeGalatMesin,
  KontrakData,
  LangkahResep,
  ModeTerapkanResep,
  OpsiEkspor,
  OpsiLatih,
  OpsiPrediksi,
  PermintaanWorker,
  ProgresWorker,
  VersiPustaka,
} from "./tipe";

interface PyProxyMinimal {
  destroy?: () => void;
  toJs?: () => unknown;
}

interface PyodideInstansi {
  version: string;
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string, opts?: { encoding: string }) => void;
  };
  globals: {
    set: (nama: string, nilai: unknown) => void;
    delete: (nama: string) => void;
  };
  loadPackage: (paket: string[]) => Promise<void>;
  runPythonAsync: (kode: string) => Promise<unknown>;
  toPy: (nilai: unknown) => PyProxyMinimal;
}

interface ModulPyodide {
  loadPyodide: (opsi: { indexURL: string }) => Promise<PyodideInstansi>;
}

interface BundelMesin {
  versi: string;
  hashMesin?: string;
  berkas: Record<string, string>;
}

const JEMBATAN_PYTHON = `
import io
import json
import re
import sys
import joblib
import pandas as pd
import sklearn
import pyodide

import racik_mesin
from racik_mesin.data import DataTidakSah, baca_csv, profil
from racik_mesin.ekspor import csv_aman, notebook
from racik_mesin.kontrak import bandingkan_kontrak, ke_odcs, periksa_kontrak, usulkan_kontrak
from racik_mesin.laporan import kartu_model, model_ke_bytes, paket, versi_pustaka
from racik_mesin.model import bentuk_form, cek_kebocoran, latih, prediksi, sarankan_latihan
from racik_mesin.resep import ke_csv, sarankan_resep, terapkan_resep

_STATE = {
    "df": None,
    "status_kontrak": None,
    "pipa": None,
    "fitur": None,
    "hasil_latih": None,
    "model_eksperimen_id": None,
    "csv_resep": None,
}


def _bersih_json(nilai):
    if isinstance(nilai, dict):
        return {str(k): _bersih_json(v) for k, v in nilai.items()}
    if isinstance(nilai, list):
        return [_bersih_json(v) for v in nilai]
    if isinstance(nilai, float) and (nilai != nilai or nilai in (float("inf"), float("-inf"))):
        return None
    if hasattr(nilai, "item"):
        return _bersih_json(nilai.item())
    return nilai


def _nilai_sel(v):
    if pd.isna(v):
        return None
    if isinstance(v, bool):
        return bool(v)
    return _bersih_json(v)


def _ok(data):
    return json.dumps({"ok": True, "data": _bersih_json(data)}, allow_nan=False)


def _galat(kode, pesan):
    return json.dumps({"ok": False, "kode": kode, "pesan": pesan})


def _versi():
    return {
        "pyodide": str(pyodide.__version__),
        "pandas": str(pd.__version__),
        "scikit_learn": str(sklearn.__version__),
        "joblib": str(joblib.__version__),
        "racik_mesin": str(racik_mesin.__version__),
    }


def _baca(isi_bytes, desimal="."):
    try:
        df = baca_csv(bytes(isi_bytes), desimal=desimal)
        _STATE["df"] = df
        _STATE["status_kontrak"] = None
        _STATE["pipa"] = None
        _STATE["fitur"] = None
        _STATE["hasil_latih"] = None
        _STATE["model_eksperimen_id"] = None
        _STATE["csv_resep"] = None
        pratinjau_baris = [
            [_nilai_sel(v) for v in row]
            for row in df.head(50).itertuples(index=False, name=None)
        ]
        return _ok({
            "baris": int(len(df)),
            "jumlah_kolom": int(df.shape[1]),
            "kolom": [str(c) for c in df.columns],
            "pratinjau": {
                "kolom": [str(c) for c in df.columns],
                "baris": pratinjau_baris,
                "total_baris": int(len(df)),
            },
        })
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Berkas CSV gagal dibaca. Periksa format berkas lalu coba lagi.")


def _profil():
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        return _ok(profil(_STATE["df"]))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal membuat profil data.")


def _usulkan_kontrak(nama):
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        return _ok(usulkan_kontrak(_STATE["df"], nama))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal mengusulkan kontrak data.")


def _periksa_kontrak(kontrak_json, isi_bytes=None, desimal=".", abaikan_json="[]"):
    try:
        kontrak = json.loads(kontrak_json)
        abaikan = [str(c) for c in json.loads(abaikan_json or "[]")]
        if abaikan:
            himpunan = set(abaikan)
            kontrak = {
                **kontrak,
                "kolom": [k for k in kontrak.get("kolom", []) if k.get("nama") not in himpunan],
            }
        if isi_bytes is not None:
            df_target = baca_csv(bytes(isi_bytes), desimal=desimal)
            hasil = periksa_kontrak(df_target, kontrak)
            jumlah_baris = int(len(df_target))
        else:
            if _STATE["df"] is None:
                return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
            hasil = periksa_kontrak(_STATE["df"], kontrak)
            jumlah_baris = int(len(_STATE["df"]))
            _STATE["status_kontrak"] = hasil["status"]
        hasil["jumlah_baris"] = jumlah_baris
        hasil["kolom_diabaikan"] = abaikan
        return _ok(hasil)
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal memeriksa kontrak data.")


def _bandingkan_kontrak(lama_json, baru_json):
    try:
        lama = json.loads(lama_json)
        baru = json.loads(baru_json)
        return _ok(bandingkan_kontrak(lama, baru))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal membandingkan versi kontrak.")


def _validasi_pola(pola):
    teks = str(pola or "")
    if len(teks) > 200:
        return _ok({"sah": False, "pesan": "Pola maksimal 200 karakter."})
    if not teks:
        return _ok({"sah": True})
    try:
        re.compile(teks)
        return _ok({"sah": True})
    except re.error as err:
        return _ok({"sah": False, "pesan": f"Pola Python tidak sah: {err}"})


def _sarankan_resep():
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        return _ok(sarankan_resep(_STATE["df"]))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal menyusun saran pembersihan.")


def _terapkan_resep(resep_json, mode="pratinjau"):
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        resep = json.loads(resep_json)
        if not isinstance(resep, list):
            return _galat("data_tidak_sah", "Resep harus berupa daftar langkah.")
        df_asal = _STATE["df"]
        df_baru, laporan = terapkan_resep(df_asal, resep)
        csv_asal = ke_csv(df_asal)
        csv_baru = ke_csv(df_baru)
        sama_dengan_awal = (csv_baru == csv_asal)
        pratinjau_baris = [
            [_nilai_sel(v) for v in row]
            for row in df_baru.head(50).itertuples(index=False, name=None)
        ]
        hasil_profil = profil(df_baru)
        _STATE["csv_resep"] = csv_baru if mode == "simpan" else None
        return _ok({
            "mode": mode,
            "laporan": laporan,
            "baris": int(len(df_baru)),
            "jumlah_kolom": int(df_baru.shape[1]),
            "kolom": [str(c) for c in df_baru.columns],
            "sama_dengan_awal": bool(sama_dengan_awal),
            "profil": hasil_profil,
            "pratinjau": {
                "kolom": [str(c) for c in df_baru.columns],
                "baris": pratinjau_baris,
                "total_baris": int(len(df_baru)),
            },
        })
    except DataTidakSah as err:
        _STATE["csv_resep"] = None
        return _galat("data_tidak_sah", str(err))
    except Exception:
        _STATE["csv_resep"] = None
        return _galat("galat_mesin", "Gagal menerapkan resep pembersihan.")


def _ambil_csv_resep_bytes():
    isi = _STATE.get("csv_resep")
    _STATE["csv_resep"] = None
    return isi


def _sarankan_latihan(target):
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        return _ok(sarankan_latihan(_STATE["df"], target))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal menyusun saran pelatihan.")


def _cek_kebocoran(target, tugas):
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        return _ok(cek_kebocoran(_STATE["df"], target, tugas))
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal memeriksa kebocoran fitur.")


def _latih(opsi_json, lapor_js):
    if _STATE["df"] is None:
        return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
    try:
        opsi = json.loads(opsi_json)
        status_kontrak = opsi.get("status_kontrak")
        if status_kontrak == "ditolak" or (status_kontrak is None and _STATE["status_kontrak"] == "ditolak"):
            return _galat("data_ditolak", "Data berstatus ditolak tidak boleh dilatih.")
        def _lapor(indeks, total, nama_algoritma):
            lapor_js(int(indeks) + 1, int(total), str(nama_algoritma))

        hasil, pipa = latih(
            _STATE["df"],
            opsi["target"],
            opsi["tugas"],
            opsi["algoritma"],
            opsi.get("cfg"),
            lapor=_lapor,
        )
        _STATE["pipa"] = pipa
        _STATE["fitur"] = hasil["fitur"]
        _STATE["hasil_latih"] = hasil
        _STATE["model_eksperimen_id"] = None
        return _ok(hasil)
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Pelatihan model gagal dijalankan.")


def _muat_model(model_bytes, eksperimen_id):
    try:
        muatan = joblib.load(io.BytesIO(bytes(model_bytes)))
        if not isinstance(muatan, dict) or "pipeline" not in muatan or "fitur" not in muatan:
            return _galat("data_tidak_sah", "Format berkas model tidak valid. Silakan latih ulang model.")
        pipa = muatan["pipeline"]
        fitur = [str(f) for f in muatan["fitur"]]
        form = bentuk_form(pipa, fitur)
        _STATE["pipa"] = pipa
        _STATE["fitur"] = fitur
        _STATE["model_eksperimen_id"] = str(eksperimen_id)
        return _ok({
            "eksperimen_id": str(eksperimen_id),
            "fitur": fitur,
            "form": form,
            "versi_pustaka": versi_pustaka(),
        })
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal memuat model di browser. Silakan latih ulang model.")


def _prediksi(opsi_json, isi_bytes=None):
    if _STATE["pipa"] is None or _STATE["fitur"] is None:
        return _galat("model_belum_dilatih", "Belum ada model yang dimuat.")
    try:
        opsi = json.loads(opsi_json)
        eks_id = opsi.get("eksperimen_id")
        if eks_id is not None and _STATE.get("model_eksperimen_id") != str(eks_id):
            return _galat("model_belum_dilatih", "Model di mesin tidak cocok dengan eksperimen yang dipilih. Muat ulang model.")

        if isi_bytes is not None:
            df_baru = baca_csv(bytes(isi_bytes), desimal=opsi.get("desimal", "."))
        elif opsi.get("baris") is not None:
            df_baru = pd.DataFrame(opsi["baris"])
        else:
            return _galat("data_tidak_sah", "Data baru untuk prediksi belum diberikan.")

        abaikan = [str(c) for c in (opsi.get("abaikan_kolom") or [])]
        kontrak = opsi.get("kontrak")
        status_cek = "tanpa_kontrak"
        temuan_cek = []
        if kontrak is not None:
            if abaikan:
                himpunan = set(abaikan)
                kontrak = {
                    **kontrak,
                    "kolom": [k for k in kontrak.get("kolom", []) if k.get("nama") not in himpunan],
                }
            cek = periksa_kontrak(df_baru, kontrak)
            status_cek = cek["status"]
            temuan_cek = cek["temuan"]
            if status_cek == "ditolak":
                return _ok({
                    "ditolak": True,
                    "status": "ditolak",
                    "temuan": temuan_cek,
                    "jumlah_baris": int(len(df_baru)),
                    "kolom_diabaikan": abaikan,
                })

        hasil_df = prediksi(_STATE["pipa"], _STATE["fitur"], df_baru)
        pred_seri = hasil_df["prediksi"]
        nilai = [
            v.item() if hasattr(v, "item") else v
            for v in pred_seri.tolist()
        ]

        tugas_opsi = opsi.get("tugas")
        if tugas_opsi == "regresi" or (
            tugas_opsi is None
            and pd.api.types.is_numeric_dtype(pred_seri)
            and not pd.api.types.is_bool_dtype(pred_seri)
        ):
            ringkasan = {
                "jenis": "regresi",
                "min": float(pred_seri.min()),
                "median": float(pred_seri.median()),
                "maks": float(pred_seri.max()),
                "rata_rata": float(pred_seri.mean()),
            }
        else:
            vc = pred_seri.astype(str).value_counts()
            ringkasan = {
                "jenis": "klasifikasi",
                "hitung": {str(k): int(v) for k, v in vc.items()},
            }

        pratinjau_baris = [
            [_nilai_sel(v) for v in row]
            for row in hasil_df.head(100).itertuples(index=False, name=None)
        ]

        return _ok({
            "ditolak": False,
            "status": status_cek,
            "temuan": temuan_cek,
            "jumlah_baris": int(len(hasil_df)),
            "prediksi": nilai,
            "pratinjau": {
                "kolom": [str(c) for c in hasil_df.columns],
                "baris": pratinjau_baris,
                "total_baris": int(len(hasil_df)),
            },
            "ringkasan": ringkasan,
            "csv_aman": csv_aman(hasil_df),
            "kolom_diabaikan": abaikan,
        })
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Prediksi gagal dijalankan.")


def _ekspor_teks(opsi_json):
    try:
        opsi = json.loads(opsi_json)
        jenis = opsi["jenis"]
        if jenis == "csv":
            if _STATE["df"] is None:
                return _galat("data_belum_dibaca", "Belum ada data untuk diekspor.")
            return _ok({"jenis": "csv", "teks": csv_aman(_STATE["df"])})
        if jenis == "notebook":
            teks = notebook(
                opsi["nama_file"],
                opsi["target"],
                opsi["tugas"],
                opsi["algoritma"],
                opsi["cfg"],
                desimal=opsi.get("desimal", "."),
            )
            return _ok({"jenis": "notebook", "teks": teks})
        if jenis == "odcs":
            data = ke_odcs(opsi["kontrak"], opsi["id_kontrak"])
            return _ok({"jenis": "odcs", "data": data})
        if jenis == "kartu_model":
            html = kartu_model(
                opsi["hasil"],
                opsi["info"],
                opsi.get("pustaka") or versi_pustaka(),
            )
            return _ok({"jenis": "kartu_model", "html": html})
        return _galat("data_tidak_sah", "Jenis ekspor tidak dikenal.")
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Ekspor gagal dijalankan.")


def _ekspor_model_bytes():
    if _STATE["pipa"] is None or _STATE["fitur"] is None:
        raise DataTidakSah("Belum ada model yang siap diekspor.")
    return model_ke_bytes(_STATE["pipa"], _STATE["fitur"])


def _ekspor_paket_bytes(opsi_json, model_bytes, data_bytes=None):
    opsi = json.loads(opsi_json)
    nb_opsi = opsi["notebook_opsi"]
    nb_teks = notebook(
        nb_opsi["nama_file"],
        nb_opsi["target"],
        nb_opsi["tugas"],
        nb_opsi["algoritma"],
        nb_opsi["cfg"],
        desimal=nb_opsi.get("desimal", "."),
    )
    data_tuple = None
    if data_bytes is not None and opsi.get("data_nama"):
        data_tuple = (str(opsi["data_nama"]), bytes(data_bytes))
    return paket(
        opsi["hasil"],
        opsi["info"],
        bytes(model_bytes),
        nb_teks,
        desimal=opsi.get("desimal", "."),
        data=data_tuple,
    )
`;

let pyodide: PyodideInstansi | null = null;
let versiTerakhir: VersiPustaka | null = null;

function kirimProgres(id: string, isi: ProgresWorker): void {
  const pesan: BalasanWorker = { id, jenis: "progres", isi };
  self.postMessage(pesan);
}

function kirimHasil<T>(id: string, isi: T, transfer?: Transferable[]): void {
  const pesan: BalasanWorker<T> = { id, jenis: "hasil", isi };
  if (transfer && transfer.length > 0) {
    self.postMessage(pesan, transfer);
  } else {
    self.postMessage(pesan);
  }
}

function kirimGalat(id: string, kode: KodeGalatMesin, pesan: string): void {
  const balasan: BalasanWorker = {
    id,
    jenis: "galat",
    isi: { kode, pesan } satisfies GalatWorker,
  };
  self.postMessage(balasan);
}

function bacaBalasanPython(teksJson: unknown):
  | { ok: true; data: unknown }
  | { ok: false; kode: KodeGalatMesin; pesan: string } {
  if (typeof teksJson !== "string") {
    return {
      ok: false,
      kode: "galat_mesin",
      pesan: "Balasan dari mesin tidak valid.",
    };
  }
  return JSON.parse(teksJson) as
    | { ok: true; data: unknown }
    | { ok: false; kode: KodeGalatMesin; pesan: string };
}

async function muatPyodideDanMesin(id: string): Promise<HasilMuat> {
  const mulai = performance.now();

  if (pyodide && versiTerakhir) {
    return {
      versi: versiTerakhir,
      waktu_muat_ms: 0,
    };
  }

  kirimProgres(id, {
    tahap: "pyodide",
    pesan: "Memuat Pyodide 314.0.8 dari jsDelivr...",
  });

  let modulPyodide: ModulPyodide;
  try {
    modulPyodide = (await import(
      /* webpackIgnore: true */ PYODIDE_MODULE_URL
    )) as ModulPyodide;
  } catch {
    throw {
      kode: "gagal_muat_pyodide" as KodeGalatMesin,
      pesan:
        "Gagal mengunduh Pyodide dari jsDelivr. Periksa koneksi jaringan atau pengaturan browser.",
    };
  }

  let instansi: PyodideInstansi;
  try {
    instansi = await modulPyodide.loadPyodide({
      indexURL: PYODIDE_INDEX_URL,
    });
  } catch {
    throw {
      kode: "gagal_muat_pyodide" as KodeGalatMesin,
      pesan:
        "Gagal menjalankan runtime Pyodide di browser. Coba muat ulang halaman.",
    };
  }

  kirimProgres(id, {
    tahap: "paket",
    pesan: "Memuat pandas, scikit-learn, dan joblib...",
  });

  try {
    await instansi.loadPackage(["pandas", "scikit-learn", "joblib"]);
  } catch {
    throw {
      kode: "gagal_muat_pyodide" as KodeGalatMesin,
      pesan:
        "Gagal mengunduh paket pandas, scikit-learn, atau joblib dari jsDelivr.",
    };
  }

  kirimProgres(id, {
    tahap: "mesin",
    pesan: "Memasang paket racik_mesin...",
  });

  const responBundel = await fetch(
    new URL(BUNDEL_MESIN_URL, self.location.origin),
  );
  if (!responBundel.ok) {
    throw {
      kode: "galat_mesin" as KodeGalatMesin,
      pesan: "Gagal mengambil berkas kemasan racik_mesin.",
    };
  }

  const bundel = (await responBundel.json()) as BundelMesin;
  const akarVirtual = "/home/pyodide";

  for (const [jalurRelatif, isiFile] of Object.entries(bundel.berkas)) {
    const jalurPenuh = `${akarVirtual}/${jalurRelatif}`;
    const indeksSlash = jalurPenuh.lastIndexOf("/");
    if (indeksSlash > 0) {
      instansi.FS.mkdirTree(jalurPenuh.slice(0, indeksSlash));
    }
    instansi.FS.writeFile(jalurPenuh, isiFile, { encoding: "utf8" });
  }

  await instansi.runPythonAsync(
    `import sys\nif "${akarVirtual}" not in sys.path:\n    sys.path.insert(0, "${akarVirtual}")\n`,
  );
  await instansi.runPythonAsync(JEMBATAN_PYTHON);

  const versiJson = await instansi.runPythonAsync("json.dumps(_versi())");
  const versi = {
    ...(JSON.parse(String(versiJson)) as Omit<VersiPustaka, "hash_mesin">),
    hash_mesin: bundel.hashMesin ?? "",
  } satisfies VersiPustaka;

  pyodide = instansi;
  versiTerakhir = versi;

  const durasi = Math.round(performance.now() - mulai);
  kirimProgres(id, {
    tahap: "siap",
    pesan: "Mesin Python siap dipakai.",
  });

  return {
    versi,
    waktu_muat_ms: durasi,
  };
}

function pastikanSiap(): PyodideInstansi {
  if (!pyodide) {
    throw {
      kode: "belum_dimuat" as KodeGalatMesin,
      pesan: "Mesin Python belum dimuat. Jalankan muat terlebih dahulu.",
    };
  }
  return pyodide;
}

self.onmessage = async (event: MessageEvent<PermintaanWorker>) => {
  const { id, aksi, isi } = event.data;

  try {
    if (aksi === "muat") {
      const hasil = await muatPyodideDanMesin(id);
      kirimHasil(id, hasil);
      return;
    }

    const py = pastikanSiap();

    if (aksi === "baca") {
      const payload = isi as IsiBaca;
      if (!payload || !(payload.buffer instanceof ArrayBuffer)) {
        kirimGalat(id, "data_tidak_sah", "Isi berkas CSV tidak ditemukan.");
        return;
      }
      if (payload.buffer.byteLength > BATAS_UKURAN_FILE_BYTE) {
        kirimGalat(
          id,
          "file_terlalu_besar",
          "Ukuran berkas melebihi batas 10 MB.",
        );
        return;
      }

      const desimal = payload.desimal ?? ".";
      py.globals.set("_rd_bytes", new Uint8Array(payload.buffer));
      py.globals.set("_rd_desimal", desimal);
      try {
        const raw = await py.runPythonAsync("_baca(_rd_bytes, _rd_desimal)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_bytes");
        py.globals.delete("_rd_desimal");
      }
      return;
    }

    if (aksi === "profil") {
      const raw = await py.runPythonAsync("_profil()");
      const res = bacaBalasanPython(raw);
      if (!res.ok) {
        kirimGalat(id, res.kode, res.pesan);
        return;
      }
      kirimHasil(id, res.data);
      return;
    }

    if (aksi === "usulkanKontrak") {
      const payload = isi as { nama: string };
      py.globals.set("_rd_nama", payload?.nama ?? "Kontrak data");
      try {
        const raw = await py.runPythonAsync("_usulkan_kontrak(_rd_nama)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_nama");
      }
      return;
    }

    if (aksi === "periksaKontrak") {
      const payload = isi as {
        kontrak: KontrakData;
        buffer?: ArrayBuffer;
        desimal?: "." | ",";
        abaikanKolom?: string[];
      };
      if (
        payload.buffer &&
        payload.buffer.byteLength > BATAS_UKURAN_FILE_BYTE
      ) {
        kirimGalat(
          id,
          "file_terlalu_besar",
          "Ukuran berkas melebihi batas 10 MB.",
        );
        return;
      }
      py.globals.set("_rd_kontrak", JSON.stringify(payload.kontrak));
      if (payload.buffer) {
        py.globals.set("_rd_bytes", new Uint8Array(payload.buffer));
      }
      py.globals.set("_rd_desimal", payload.desimal ?? ".");
      py.globals.set(
        "_rd_abaikan",
        JSON.stringify(payload.abaikanKolom ?? []),
      );
      try {
        const raw = await py.runPythonAsync(
          payload.buffer
            ? "_periksa_kontrak(_rd_kontrak, _rd_bytes, _rd_desimal, _rd_abaikan)"
            : "_periksa_kontrak(_rd_kontrak, None, _rd_desimal, _rd_abaikan)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_kontrak");
        if (payload.buffer) {
          py.globals.delete("_rd_bytes");
        }
        py.globals.delete("_rd_desimal");
        py.globals.delete("_rd_abaikan");
      }
      return;
    }

    if (aksi === "bandingkanKontrak") {
      const payload = isi as { lama: KontrakData; baru: KontrakData };
      py.globals.set("_rd_lama", JSON.stringify(payload.lama));
      py.globals.set("_rd_baru", JSON.stringify(payload.baru));
      try {
        const raw = await py.runPythonAsync(
          "_bandingkan_kontrak(_rd_lama, _rd_baru)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_lama");
        py.globals.delete("_rd_baru");
      }
      return;
    }

    if (aksi === "validasiPola") {
      const payload = isi as { pola: string };
      py.globals.set("_rd_pola", payload?.pola ?? "");
      try {
        const raw = await py.runPythonAsync("_validasi_pola(_rd_pola)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_pola");
      }
      return;
    }

    if (aksi === "sarankanResep") {
      kirimProgres(id, {
        tahap: "saran_resep",
        pesan: "Menyusun saran pembersihan dari data...",
      });
      const raw = await py.runPythonAsync("_sarankan_resep()");
      const res = bacaBalasanPython(raw);
      if (!res.ok) {
        kirimGalat(id, res.kode, res.pesan);
        return;
      }
      kirimHasil(id, res.data);
      return;
    }

    if (aksi === "terapkanResep") {
      const payload = isi as {
        resep: LangkahResep[];
        mode?: ModeTerapkanResep;
      };
      const mode: ModeTerapkanResep =
        payload?.mode === "simpan" ? "simpan" : "pratinjau";
      kirimProgres(id, {
        tahap: "resep",
        pesan:
          mode === "simpan"
            ? "Menerapkan resep dan menyiapkan versi data baru..."
            : "Menghitung pratinjau resep dari data awal...",
      });

      py.globals.set("_rd_resep", JSON.stringify(payload?.resep ?? []));
      py.globals.set("_rd_mode", mode);
      try {
        const raw = await py.runPythonAsync(
          "_terapkan_resep(_rd_resep, _rd_mode)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }

        if (mode === "simpan") {
          const proxy = (await py.runPythonAsync(
            "_ambil_csv_resep_bytes()",
          )) as PyProxyMinimal;
          try {
            const bytes = proxy?.toJs ? (proxy.toJs() as Uint8Array) : null;
            if (!bytes) {
              kirimGalat(
                id,
                "galat_mesin",
                "Gagal mengambil berkas CSV hasil resep.",
              );
              return;
            }
            const buffer = bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            ) as ArrayBuffer;
            kirimHasil(
              id,
              { ...(res.data as Record<string, unknown>), csv_bytes: buffer },
              [buffer],
            );
          } finally {
            proxy?.destroy?.();
          }
          return;
        }

        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_resep");
        py.globals.delete("_rd_mode");
      }
      return;
    }

    if (aksi === "sarankanLatihan") {
      const payload = isi as { target: string };
      kirimProgres(id, {
        tahap: "saran_latihan",
        pesan: "Memeriksa target, kebocoran fitur, dan menyusun saran latihan...",
      });
      py.globals.set("_rd_target", payload?.target ?? "");
      try {
        const raw = await py.runPythonAsync("_sarankan_latihan(_rd_target)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_target");
      }
      return;
    }

    if (aksi === "cekKebocoran") {
      const payload = isi as { target: string; tugas: "klasifikasi" | "regresi" };
      py.globals.set("_rd_target", payload.target);
      py.globals.set("_rd_tugas", payload.tugas);
      try {
        const raw = await py.runPythonAsync(
          "_cek_kebocoran(_rd_target, _rd_tugas)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_target");
        py.globals.delete("_rd_tugas");
      }
      return;
    }

    if (aksi === "latih") {
      const payload = isi as OpsiLatih;
      const lapor = (selesai: number, total: number, algoritma: string) => {
        kirimProgres(id, {
          tahap: "latih",
          selesai,
          total,
          algoritma,
          pesan: `Melatih ${algoritma} (${selesai} dari ${total})`,
        });
      };

      py.globals.set("_rd_opsi", JSON.stringify(payload));
      py.globals.set("_rd_lapor", lapor);
      try {
        const raw = await py.runPythonAsync("_latih(_rd_opsi, _rd_lapor)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_opsi");
        py.globals.delete("_rd_lapor");
      }
      return;
    }

    if (aksi === "muatModel") {
      const payload = isi as { buffer: ArrayBuffer; eksperimenId: string };
      if (!payload || !(payload.buffer instanceof ArrayBuffer)) {
        kirimGalat(id, "data_tidak_sah", "Berkas model tidak ditemukan.");
        return;
      }
      kirimProgres(id, {
        tahap: "muat_model",
        pesan: "Memuat model tersimpan ke mesin browser...",
      });
      py.globals.set("_rd_model_bytes", new Uint8Array(payload.buffer));
      py.globals.set("_rd_eks_id", String(payload.eksperimenId ?? ""));
      try {
        const raw = await py.runPythonAsync(
          "_muat_model(_rd_model_bytes, _rd_eks_id)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_model_bytes");
        py.globals.delete("_rd_eks_id");
      }
      return;
    }

    if (aksi === "prediksi") {
      const payload = isi as OpsiPrediksi;
      if (
        payload.buffer &&
        payload.buffer.byteLength > BATAS_UKURAN_FILE_BYTE
      ) {
        kirimGalat(
          id,
          "file_terlalu_besar",
          "Ukuran berkas melebihi batas 10 MB.",
        );
        return;
      }
      kirimProgres(id, {
        tahap: "prediksi",
        pesan: payload.buffer
          ? "Memeriksa kontrak dan menjalankan prediksi berkas CSV..."
          : "Menjalankan prediksi satu baris...",
      });
      const opsiTanpaBuffer = {
        eksperimen_id: payload.eksperimen_id,
        tugas: payload.tugas,
        desimal: payload.desimal ?? ".",
        baris: payload.baris,
        kontrak: payload.kontrak,
        abaikan_kolom: payload.abaikan_kolom ?? [],
      };
      py.globals.set("_rd_opsi", JSON.stringify(opsiTanpaBuffer));
      if (payload.buffer) {
        py.globals.set("_rd_bytes", new Uint8Array(payload.buffer));
      }
      try {
        const raw = await py.runPythonAsync(
          payload.buffer
            ? "_prediksi(_rd_opsi, _rd_bytes)"
            : "_prediksi(_rd_opsi, None)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_opsi");
        if (payload.buffer) {
          py.globals.delete("_rd_bytes");
        }
      }
      return;
    }

    if (aksi === "ekspor") {
      const payload = isi as OpsiEkspor;
      if (payload.jenis === "model") {
        const proxy = (await py.runPythonAsync(
          "_ekspor_model_bytes()",
        )) as PyProxyMinimal;
        try {
          const bytes = proxy.toJs ? (proxy.toJs() as Uint8Array) : null;
          if (!bytes) {
            kirimGalat(id, "galat_mesin", "Gagal membaca berkas model.");
            return;
          }
          const salinan = bytes.slice().buffer;
          kirimHasil(id, { jenis: "model", buffer: salinan }, [salinan]);
        } finally {
          proxy?.destroy?.();
        }
        return;
      }

      if (payload.jenis === "paket") {
        kirimProgres(id, {
          tahap: "paket",
          pesan: "Menyiapkan paket ZIP eksperimen...",
        });
        const opsiPaket = {
          hasil: payload.hasil,
          info: payload.info,
          notebook_opsi: payload.notebook_opsi,
          desimal: payload.desimal ?? ".",
          data_nama: payload.data?.nama ?? null,
        };
        py.globals.set("_rd_opsi", JSON.stringify(opsiPaket));
        py.globals.set("_rd_model_bytes", new Uint8Array(payload.model_bytes));
        if (payload.data) {
          py.globals.set("_rd_data_bytes", new Uint8Array(payload.data.bytes));
        }
        try {
          const proxy = (await py.runPythonAsync(
            payload.data
              ? "_ekspor_paket_bytes(_rd_opsi, _rd_model_bytes, _rd_data_bytes)"
              : "_ekspor_paket_bytes(_rd_opsi, _rd_model_bytes, None)",
          )) as PyProxyMinimal;
          try {
            const bytes = proxy.toJs ? (proxy.toJs() as Uint8Array) : null;
            if (!bytes) {
              kirimGalat(id, "galat_mesin", "Gagal membuat paket ZIP.");
              return;
            }
            const salinan = bytes.slice().buffer;
            kirimHasil(id, { jenis: "paket", buffer: salinan }, [salinan]);
          } finally {
            proxy?.destroy?.();
          }
        } finally {
          py.globals.delete("_rd_opsi");
          py.globals.delete("_rd_model_bytes");
          if (payload.data) {
            py.globals.delete("_rd_data_bytes");
          }
        }
        return;
      }

      py.globals.set("_rd_opsi", JSON.stringify(payload));
      try {
        const raw = await py.runPythonAsync("_ekspor_teks(_rd_opsi)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_opsi");
      }
      return;
    }

    kirimGalat(id, "data_tidak_sah", "Aksi worker tidak dikenali.");
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "kode" in err &&
      "pesan" in err
    ) {
      const galat = err as GalatWorker;
      kirimGalat(id, galat.kode, galat.pesan);
      return;
    }
    kirimGalat(
      id,
      "galat_mesin",
      "Terjadi gangguan saat menjalankan perhitungan di browser.",
    );
  }
};
