import io
import json
import subprocess
import sys
import zipfile
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest

AKAR = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(AKAR / "mesin")]

from racik_mesin.data import DataTidakSah, baca_csv  # noqa: E402
from racik_mesin.ekspor import notebook  # noqa: E402
from racik_mesin.laporan import kartu_model, model_ke_bytes, paket  # noqa: E402
from racik_mesin.model import bentuk_form, latih, prediksi, sarankan_latihan  # noqa: E402

DATA = (AKAR / "contoh-data" / "pelanggan.csv").read_bytes()
INFO = {"nama": "Uji <script>alert(1)</script>", "data_nama": "pelanggan.csv", "data_versi": 1, "data_sha256": "a" * 64,
        "kontrak": "pelanggan 1.0.0", "kontrak_status": "lolos", "dibuat": "3 Januari 2027", "kolom_bocor": []}
CFG = {"buang": ["id_pelanggan", "tanggal_daftar", "alasan_berhenti"]}


@pytest.fixture(scope="module")
def latihan():
    return latih(baca_csv(DATA), "berhenti", "klasifikasi", ["logistic_regression"], CFG)


def test_regresi_lemah_diberi_peringatan(latihan):
    df = baca_csv(DATA)
    buang = [b["kolom"] for b in sarankan_latihan(df, "biaya_ribu")["buang"]]
    lemah, _ = latih(df, "biaya_ribu", "regresi", ["lasso"], {"buang": buang})
    assert any("hampir tidak lebih baik" in p for p in lemah["peringatan"])
    assert latihan[0]["peringatan"] == []


def test_form_dari_model(latihan):
    hasil, pipa = latihan
    f = {x["nama"]: x for x in bentuk_form(pipa, hasil["fitur"])}
    assert list(f) == hasil["fitur"] and f["lama_bulan"]["jenis"] == "angka" and "Dasar" in f["paket"]["pilihan"]
    baris = {n: x.get("bawaan", (x.get("pilihan") or [None])[0]) for n, x in f.items()}
    assert prediksi(pipa, hasil["fitur"], pd.DataFrame([baris]))["prediksi"].iloc[0] in hasil["kelas"]


def test_kode_kategori_sama_walau_file_baru_terbaca_angka():
    r = np.random.default_rng(3)
    d = pd.DataFrame({"kode": r.choice(["1", "2", "x"], 200), "n": r.normal(size=200)})
    d["t"] = np.where(d.kode == "1", "ya", "tidak")
    hasil, pipa = latih(d, "t", "klasifikasi", ["logistic_regression"])
    assert prediksi(pipa, hasil["fitur"], pd.DataFrame({"kode": [1, None, 2], "n": [0.0, 0, 0]}))["prediksi"].tolist()[::2] == ["ya", "tidak"]


def test_kolom_prediksi_tidak_ditimpa(latihan):
    with pytest.raises(DataTidakSah, match="prediksi"):
        prediksi(latihan[1], latihan[0]["fitur"], baca_csv(DATA).assign(prediksi=1))


def test_kartu_model_aman_dan_menyebut_kebocoran(latihan):
    h = kartu_model(latihan[0], {**INFO, "kolom_bocor": ["alasan_berhenti"]})
    assert "<script" not in h and "0,828" in h and "alasan_berhenti" in h and "sebab akibat" in h


def test_paket_bisa_dipakai_di_desktop(latihan, tmp_path):
    hasil, pipa = latihan
    nb = notebook("pelanggan.csv", "berhenti", "klasifikasi", ["logistic_regression"], CFG)
    z = zipfile.ZipFile(io.BytesIO(paket(hasil, INFO, model_ke_bytes(pipa, hasil["fitur"]), nb, data=("pelanggan.csv", DATA))))
    z.extractall(tmp_path)
    subprocess.run([sys.executable, "prediksi.py", "pelanggan.csv"], cwd=tmp_path, check=True)
    keluar = baca_csv((tmp_path / "pelanggan_prediksi.csv").read_bytes())
    assert keluar["prediksi"].tolist() == prediksi(pipa, hasil["fitur"], baca_csv(DATA))["prediksi"].tolist()
    kode = "\n".join("".join(s["source"]) for s in json.loads((tmp_path / "eksperimen.ipynb").read_text("utf-8"))["cells"] if s["cell_type"] == "code")
    (tmp_path / "ulang.py").write_text(kode, encoding="utf-8")
    out = subprocess.run([sys.executable, "ulang.py"], cwd=tmp_path, check=True, capture_output=True, text=True).stdout
    assert "0.828" in out and joblib.load(tmp_path / "model.joblib")["fitur"] == hasil["fitur"]


@pytest.mark.parametrize("nama", ["../x.csv", "a\\b.csv", "", "..", "model.joblib"])
def test_nama_data_berbahaya_ditolak(latihan, nama):
    with pytest.raises(DataTidakSah):
        paket(latihan[0], INFO, b"x", "{}", data=(nama, DATA))
