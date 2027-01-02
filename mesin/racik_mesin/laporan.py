"""Kartu model dan paket unduhan. Semua isi dari pengguna di-escape sebelum masuk HTML."""
from __future__ import annotations

import io
import zipfile
from html import escape
from importlib.metadata import version
from pathlib import Path

import joblib

from . import __version__
from .data import DataTidakSah

LABEL = {"f1_makro": "F1 makro", "akurasi_seimbang": "Akurasi seimbang", "akurasi": "Akurasi", "mae": "MAE", "rmse": "RMSE", "r2": "R2",
         "dasar": "Tebakan dasar", "logistic_regression": "Logistic Regression", "knn": "KNN", "naive_bayes": "Naive Bayes", "svm": "SVM",
         "svr": "SVR", "decision_tree": "Decision Tree", "random_forest": "Random Forest", "linear": "Regresi linear", "ridge": "Ridge", "lasso": "Lasso"}
BATASAN = [
    "Model hanya mengenal pola di data latihnya. Hasilnya bisa menurun pada data dari waktu atau tempat lain.",
    "Pengaruh fitur menunjukkan hubungan, bukan sebab akibat.",
    "Pemeriksaan kebocoran melihat satu kolom pada satu waktu. Kebocoran dari gabungan kolom bisa lolos.",
    "Jangan dipakai sebagai satu-satunya dasar untuk keputusan penting tentang seseorang.",
]
GAYA = """body{font:16px/1.6 system-ui,sans-serif;color:#1b1f2a;background:#fff;max-width:820px;margin:0 auto;padding:32px 20px}
h1{font-size:28px;line-height:1.25;margin:0 0 4px}h2{font-size:19px;margin:32px 0 8px}table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid #d9dce3;overflow-wrap:anywhere;vertical-align:top}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
.gulir{overflow-x:auto}.awas{border-left:4px solid #b45309;background:#fff7ed;padding:8px 16px}@media print{body{padding:0}h2{break-after:avoid}}"""


def versi_pustaka() -> dict:
    return {"racik_mesin": __version__, **{n: version(n) for n in ("pandas", "numpy", "scikit-learn", "joblib")}}


def _a(v) -> str:
    return f"{v:,.3f}".replace(",", " ").replace(".", ",").replace(" ", ".") if isinstance(v, float) else escape(str(v))


def _tabel(judul: list[str], baris: list[list], angka_mulai: int = 1) -> str:
    def sel(t, isi):
        return "".join(f'<{t}{" class=n" if i >= angka_mulai else ""}>{_a(v)}</{t}>' for i, v in enumerate(isi))
    isi = "".join("<tr>" + sel("td", b) + "</tr>" for b in baris)
    kepala = f"<thead><tr>{sel('th', judul)}</tr></thead>" if judul else ""
    return f'<div class="gulir"><table>{kepala}<tbody>{isi}</tbody></table></div>'


def kartu_model(hasil: dict, info: dict, pustaka: dict | None = None) -> str:
    """info: nama, data_nama, data_versi, data_sha256, kontrak, kontrak_status, dibuat, kolom_bocor."""
    i, kfg, pustaka = info, hasil["konfigurasi"], pustaka or versi_pustaka()
    awas = list(hasil.get("peringatan", []))
    if i.get("kolom_bocor"):
        awas.insert(0, "Kolom yang mungkin membocorkan jawaban tetap dipakai: " + ", ".join(i["kolom_bocor"]) + ". Skor di bawah bisa terlalu bagus.")
    satuan = f" MAE dan RMSE memakai satuan {hasil['target']}. Makin kecil makin baik." if hasil["tugas"] == "regresi" else ""
    metrik = LABEL[hasil["metrik"]]
    bagian = [
        f"<h1>{escape(str(i['nama']))}</h1><p>Kartu model dari RacikData, dibuat {escape(str(i['dibuat']))}</p>",
        '<div class="awas"><h2>Perhatian</h2><ul>' + "".join(f"<li>{escape(a)}</li>" for a in awas) + "</ul></div>" if awas else "",
        "<h2>Ringkasan</h2>" + _tabel([], [
            ["Menebak", hasil["target"]], ["Jenis tugas", hasil["tugas"]], ["Algoritma terpilih", LABEL.get(hasil["pemenang"], hasil["pemenang"])],
            ["Data", f"{i['data_nama']}, versi {i['data_versi']}"], ["SHA-256 data", i["data_sha256"]],
            ["Kontrak data", f"{i.get('kontrak') or 'tidak ada'}, status {i.get('kontrak_status') or 'belum diperiksa'}"],
            ["Jumlah baris", f"{hasil['baris']['latih']} untuk latih, {hasil['baris']['uji']} untuk uji, {hasil['baris']['target_kosong']} dibuang karena target kosong"],
            ["Pembagian data", f"{kfg.get('split', 'acak')}, uji {round(kfg.get('porsi_uji', 0.2) * 100)} persen, {kfg.get('lipatan', 5)} lipatan, angka acak {kfg.get('acak')}"],
        ], 9),
        f"<h2>Skor pada data uji</h2><p>Data uji tidak dipakai saat memilih model.{escape(satuan)}</p>"
        + _tabel(["Ukuran", "Model", "Tebakan dasar"], [[LABEL[k], float(v), float(hasil["uji_dasar"][k])] for k, v in hasil["uji"].items()]),
        f"<h2>Perbandingan algoritma</h2><p>Rata-rata {metrik} dari validasi silang di data latih.</p>"
        + _tabel(["Algoritma", "Rata-rata", "Simpangan"], [[LABEL.get(b["algoritma"], b["algoritma"]), b["rata_rata"], b["simpangan"]] for b in hasil["papan"]]),
    ]
    if hasil.get("matriks") and len(hasil["kelas"]) <= 50:
        bagian.append("<h2>Tebakan dibanding kenyataan</h2><p>Baris adalah kelas sebenarnya, kolom adalah tebakan model.</p>"
                      + _tabel(["Sebenarnya", *hasil["kelas"]], [[k, *b] for k, b in zip(hasil["kelas"], hasil["matriks"])]))
    bagian += [
        "<h2>Pengaruh fitur</h2><p>Seberapa banyak skor turun jika nilai fitur itu diacak.</p>" + _tabel(["Fitur", "Penurunan skor"], [[f["fitur"], float(f["nilai"])] for f in hasil["penting"][:30]]),
        "<h2>Batasan</h2><ul>" + "".join(f"<li>{escape(b)}</li>" for b in BATASAN) + "</ul>",
        "<h2>Versi perangkat lunak</h2>" + _tabel([], [[k, v] for k, v in pustaka.items()], 9),
    ]
    return ('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f"<title>{escape(str(i['nama']))}</title><style>{GAYA}</style></head><body>{''.join(bagian)}</body></html>")


BACA = """Paket eksperimen RacikData

Isi:
- kartu_model.html   ringkasan, skor, dan batasan model
- eksperimen.ipynb   mengulang pelatihan dari awal
- model.joblib       model yang sudah dilatih
- prediksi.py        contoh memakai model untuk file baru
- requirements.txt   versi library yang dipakai
- racik_mesin/       kode mesin data
{data}
Cara memakai (Python 3.13 atau yang lebih baru):
  python -m venv .venv
  .venv\\Scripts\\activate        (Windows)
  source .venv/bin/activate     (Mac atau Linux)
  pip install -r requirements.txt
  python prediksi.py file_baru.csv

File joblib bisa menjalankan kode saat dibuka. Buka hanya file dari orang yang kamu percaya.
"""
PREDIKSI = '''"""Pakai: python prediksi.py file_baru.csv"""
import sys
from pathlib import Path

import joblib

from racik_mesin.data import baca_csv
from racik_mesin.ekspor import csv_aman
from racik_mesin.model import prediksi

asal = Path(sys.argv[1])
model = joblib.load(Path(__file__).with_name("model.joblib"))
hasil = prediksi(model["pipeline"], model["fitur"], baca_csv(asal.read_bytes(), desimal={desimal!r}))
tujuan = asal.with_name(asal.stem + "_prediksi.csv")
tujuan.write_text(csv_aman(hasil), encoding="utf-8-sig", newline="")
print(f"{{len(hasil)}} baris disimpan di {{tujuan}}")
'''


def paket(hasil: dict, info: dict, model: bytes, notebook: str, desimal: str = ".", data: tuple[str, bytes] | None = None) -> bytes:
    """ZIP lengkap. Data asli hanya ikut jika pengguna memilihnya."""
    if desimal not in (".", ","):
        raise DataTidakSah("Tanda desimal harus titik atau koma.")
    if data and (not data[0] or Path(data[0]).name != data[0] or "\\" in data[0] or data[0] in (".", "..")):
        raise DataTidakSah("Nama file data tidak sah.")
    pustaka = versi_pustaka()
    isi = {
        "BACA_DULU.txt": BACA.format(data=f"- {data[0]}   data latihnya\n" if data else "\nData latih tidak ikut. Letakkan sendiri filenya di folder ini untuk menjalankan notebook.\n"),
        "kartu_model.html": kartu_model(hasil, info, pustaka), "eksperimen.ipynb": notebook, "model.joblib": model,
        "prediksi.py": PREDIKSI.format(desimal=desimal),
        "requirements.txt": "".join(f"{k}=={v}\n" for k, v in pustaka.items() if k != "racik_mesin") + "jupyterlab\n",
    }
    for f in sorted(Path(__file__).parent.glob("*.py")):
        isi[f"racik_mesin/{f.name}"] = f.read_bytes()
    if data:
        if data[0] in isi:
            raise DataTidakSah("Nama file data sama dengan nama file lain di paket.")
        isi[data[0]] = data[1]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for nama, teks in isi.items():
            z.writestr(nama, teks)
    return buf.getvalue()


def model_ke_bytes(pipa, fitur: list[str]) -> bytes:
    buf = io.BytesIO()
    joblib.dump({"pipeline": pipa, "fitur": fitur}, buf, compress=3)
    return buf.getvalue()
