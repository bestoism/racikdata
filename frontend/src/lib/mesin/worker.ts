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
import sys
import joblib
import pandas as pd
import sklearn
import pyodide

import racik_mesin
from racik_mesin.data import DataTidakSah, baca_csv, profil
from racik_mesin.ekspor import csv_aman, notebook
from racik_mesin.kontrak import ke_odcs, periksa_kontrak, usulkan_kontrak
from racik_mesin.model import cek_kebocoran, latih, prediksi

_STATE = {
    "df": None,
    "status_kontrak": None,
    "pipa": None,
    "fitur": None,
    "hasil_latih": None,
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


def _periksa_kontrak(kontrak_json, isi_bytes=None, desimal="."):
    try:
        kontrak = json.loads(kontrak_json)
        if isi_bytes is not None:
            df_target = baca_csv(bytes(isi_bytes), desimal=desimal)
            hasil = periksa_kontrak(df_target, kontrak)
        else:
            if _STATE["df"] is None:
                return _galat("data_belum_dibaca", "Belum ada data yang dibaca.")
            hasil = periksa_kontrak(_STATE["df"], kontrak)
            _STATE["status_kontrak"] = hasil["status"]
        return _ok(hasil)
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Gagal memeriksa kontrak data.")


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
    if _STATE["status_kontrak"] == "ditolak":
        return _galat("data_ditolak", "Data berstatus ditolak tidak boleh dilatih.")
    try:
        opsi = json.loads(opsi_json)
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
        return _ok(hasil)
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Pelatihan model gagal dijalankan.")


def _prediksi(opsi_json, isi_bytes=None):
    if _STATE["pipa"] is None or _STATE["fitur"] is None:
        return _galat("model_belum_dilatih", "Belum ada model yang dilatih.")
    try:
        opsi = json.loads(opsi_json)
        if isi_bytes is not None:
            df_baru = baca_csv(bytes(isi_bytes), desimal=opsi.get("desimal", "."))
        elif opsi.get("baris") is not None:
            df_baru = pd.DataFrame(opsi["baris"])
        else:
            return _galat("data_tidak_sah", "Data baru untuk prediksi belum diberikan.")

        kontrak = opsi.get("kontrak")
        if kontrak is not None:
            cek = periksa_kontrak(df_baru, kontrak)
            if cek["status"] == "ditolak":
                return _galat("data_ditolak", "Data baru berstatus ditolak sehingga prediksi dihentikan.")

        hasil_df = prediksi(_STATE["pipa"], _STATE["fitur"], df_baru)
        nilai = [
            v.item() if hasattr(v, "item") else v
            for v in hasil_df["prediksi"].tolist()
        ]
        return _ok({"jumlah_baris": int(len(nilai)), "prediksi": nilai})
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
            )
            return _ok({"jenis": "notebook", "teks": teks})
        if jenis == "odcs":
            data = ke_odcs(opsi["kontrak"], opsi["id_kontrak"])
            return _ok({"jenis": "odcs", "data": data})
        return _galat("data_tidak_sah", "Jenis ekspor tidak dikenal.")
    except DataTidakSah as err:
        return _galat("data_tidak_sah", str(err))
    except Exception:
        return _galat("galat_mesin", "Ekspor gagal dijalankan.")


def _ekspor_model_bytes():
    if _STATE["pipa"] is None or _STATE["fitur"] is None:
        raise DataTidakSah("Belum ada model yang siap diekspor.")
    buf = io.BytesIO()
    joblib.dump({"pipeline": _STATE["pipa"], "fitur": _STATE["fitur"]}, buf)
    return buf.getvalue()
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

    if (aksi === "terapkanResep") {
      kirimGalat(id, "belum_tersedia", "Fitur resep pembersihan belum tersedia.");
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
      py.globals.set(
        "_rd_bytes",
        payload.buffer ? new Uint8Array(payload.buffer) : null,
      );
      py.globals.set("_rd_desimal", payload.desimal ?? ".");
      try {
        const raw = await py.runPythonAsync(
          "_periksa_kontrak(_rd_kontrak, _rd_bytes, _rd_desimal)",
        );
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_kontrak");
        py.globals.delete("_rd_bytes");
        py.globals.delete("_rd_desimal");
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
      const opsiTanpaBuffer = {
        desimal: payload.desimal ?? ".",
        baris: payload.baris,
        kontrak: payload.kontrak,
      };
      py.globals.set("_rd_opsi", JSON.stringify(opsiTanpaBuffer));
      py.globals.set(
        "_rd_bytes",
        payload.buffer ? new Uint8Array(payload.buffer) : null,
      );
      try {
        const raw = await py.runPythonAsync("_prediksi(_rd_opsi, _rd_bytes)");
        const res = bacaBalasanPython(raw);
        if (!res.ok) {
          kirimGalat(id, res.kode, res.pesan);
          return;
        }
        kirimHasil(id, res.data);
      } finally {
        py.globals.delete("_rd_opsi");
        py.globals.delete("_rd_bytes");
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
