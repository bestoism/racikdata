import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

AKAR = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(AKAR / "mesin"), str(AKAR / "contoh-data")]

from buat_contoh import buat  # noqa: E402
from racik_mesin.data import DataTidakSah, baca_csv, profil  # noqa: E402
from racik_mesin.ekspor import csv_aman, notebook  # noqa: E402
from racik_mesin.kontrak import bandingkan_kontrak, ke_odcs, periksa_kontrak, usulkan_kontrak  # noqa: E402
from racik_mesin.model import cek_kebocoran, klaster, latih, periksa_label, prediksi  # noqa: E402

BUANG = ["id_pelanggan", "alasan_berhenti", "tanggal_daftar"]


@pytest.fixture(scope="module")
def df():
    return buat()[0]


def test_baca_csv_titik_koma_dan_desimal_koma():
    d = baca_csv("nama;nilai\na;1,5\nb;2,5\n".encode(), desimal=",")
    assert d["nilai"].tolist() == [1.5, 2.5]


@pytest.mark.parametrize("isi", [b"", b"a,b\n", b"a,a \n1,2\n", b"a,b\n1,2,\n3,4,\n", b"a,b\n1,2\n3,4,5\n"])
def test_baca_csv_menolak_file_rusak(isi):
    with pytest.raises(DataTidakSah):
        baca_csv(isi)


def test_baca_csv_menjaga_nol_di_depan_dan_angka():
    csv_teks = "hp,kode,kosong_kode,nol,desimal\n081234567890,007,,0,0.5\n081299998888,008,009,0,1.25\n"
    d = baca_csv(csv_teks.encode())
    assert d["hp"].tolist() == ["081234567890", "081299998888"]
    assert d["kode"].tolist() == ["007", "008"]
    assert pd.isna(d.loc[0, "kosong_kode"])
    assert d.loc[1, "kosong_kode"] == "009"
    assert pd.api.types.is_numeric_dtype(d["nol"])
    assert d["nol"].tolist() == [0, 0]
    assert pd.api.types.is_numeric_dtype(d["desimal"])
    assert d["desimal"].tolist() == [0.5, 1.25]

    p = {k["nama"]: k for k in profil(d)["kolom"]}
    assert p["hp"]["tipe"] in ("teks", "kategori")
    assert p["kode"]["tipe"] in ("teks", "kategori")
    assert p["kosong_kode"]["kosong"] == 1
    assert p["nol"]["tipe"] == "bilangan_bulat"
    assert p["desimal"]["tipe"] == "desimal"


def test_profil(df):
    p = {k["nama"]: k for k in profil(df)["kolom"]}
    assert p["biaya_ribu"]["kosong"] == 60 and p["paket"]["tipe"] == "kategori"
    assert p["tanggal_daftar"]["tipe"] == "tanggal"


def test_kontrak_lolos_untuk_data_asal(df):
    assert periksa_kontrak(df, usulkan_kontrak(df, "x"))["status"] == "lolos"


def test_kontrak_menangkap_pelanggaran_dan_nomor_baris(df):
    k = usulkan_kontrak(df, "x")
    b = df.copy()
    b.loc[3, "paket"], b.loc[7, "lama_bulan"], b.loc[9, "id_pelanggan"] = "Premium", -4, "P00000"
    h = periksa_kontrak(b, k)
    t = {(x["kolom"], x["aturan"]): x for x in h["temuan"]}
    assert h["status"] == "ditolak"
    assert t[("paket", "nilai_sah")]["contoh_baris"] == [5]
    assert t[("lama_bulan", "min")]["contoh_baris"] == [9]
    assert t[("id_pelanggan", "unik")]["contoh_baris"] == [2, 11]


def test_versi_kontrak(df):
    a = usulkan_kontrak(df, "x")
    b = json.loads(json.dumps(a))
    b["kolom"] = b["kolom"][1:]
    assert bandingkan_kontrak(a, b)["versi_usulan"] == "2.0.0"
    c = json.loads(json.dumps(a))
    c["kolom"][0]["unik"] = False
    assert bandingkan_kontrak(a, c)["versi_usulan"] == "1.1.0"
    assert bandingkan_kontrak(a, a)["versi_usulan"] == "1.0.0"


def test_odcs_sah_menurut_skema_resmi(df):
    js = pytest.importorskip("jsonschema")
    skema = AKAR / "kontrak" / "odcs-json-schema-v3.1.0.json"
    js.validate(ke_odcs(usulkan_kontrak(df, "x"), "abc"), json.loads(skema.read_text()))


def test_kebocoran(df):
    t = {(x["kolom"], x["jenis"]) for x in cek_kebocoran(df, "berhenti", "klasifikasi")}
    assert ("alasan_berhenti", "terlalu_sempurna") in t and ("id_pelanggan", "mirip_id") in t
    assert not any(k in ("paket", "lama_bulan", "kota") for k, _ in t)


def test_klasifikasi_mengalahkan_dasar(df):
    h, m = latih(df, "berhenti", "klasifikasi", ["logistic_regression", "random_forest"], {"buang": BUANG})
    assert h["uji"]["f1_makro"] > h["uji_dasar"]["f1_makro"] + 0.2
    assert h["baris"]["latih"] + h["baris"]["uji"] == len(df)
    assert len(prediksi(m, h["fitur"], df.head(5))) == 5
    with pytest.raises(DataTidakSah):
        prediksi(m, h["fitur"], df[["kota"]])


@pytest.mark.parametrize("algo", ["knn", "naive_bayes", "svm", "decision_tree"])
def test_semua_klasifikasi_jalan(df, algo):
    latih(df.head(400), "berhenti", "klasifikasi", [algo], {"buang": BUANG, "lipatan": 3})


@pytest.mark.parametrize("algo", ["linear", "ridge", "lasso", "knn", "svr", "decision_tree", "random_forest"])
def test_semua_regresi_jalan(df, algo):
    d = df.assign(y=df["lama_bulan"] * 2.0 + df["jumlah_keluhan"])
    h, _ = latih(d.head(400), "y", "regresi", [algo], {"buang": BUANG + ["berhenti"], "lipatan": 3})
    assert h["pemenang"] == algo


def test_split_grup_dan_waktu(df):
    d = df.assign(cabang=np.arange(len(df)) % 40)
    h, _ = latih(d, "berhenti", "klasifikasi", ["decision_tree"], {"split": "grup", "kolom_grup": "cabang", "buang": BUANG})
    assert "cabang" not in h["fitur"]
    latih(df, "berhenti", "klasifikasi", ["decision_tree"], {"split": "waktu", "kolom_waktu": "tanggal_daftar", "buang": BUANG[:2]})


def test_target_buruk_ditolak(df):
    with pytest.raises(DataTidakSah):
        latih(df, "kota", "regresi", ["ridge"], {})
    with pytest.raises(DataTidakSah):
        latih(df.assign(berhenti="ya"), "berhenti", "klasifikasi", ["svm"], {})


def test_pemeriksa_label_lebih_baik_dari_acak(df):
    _, tanam = buat()
    t = periksa_label(df, "berhenti", BUANG)[:40]
    tepat = len({x["baris"] for x in t} & set(tanam)) / len(t)
    assert tepat > 3 * len(tanam) / len(df)


@pytest.mark.parametrize("algo", ["kmeans", "gmm", "hierarki", "dbscan"])
def test_klaster(algo):
    r = np.random.default_rng(1)
    d = pd.DataFrame(np.vstack([r.normal(c, 0.2, (60, 2)) for c in (0, 5, 10)]), columns=["a", "b"])
    assert klaster(d, ["a", "b"], algo, 3)["jumlah"] == 3


def test_csv_aman():
    t = csv_aman(pd.DataFrame({"a": ["=1+1", "ok"], "n": [-1, 2]}))
    assert "'=1+1" in t and "-1" in t and "'-1" not in t


def test_notebook_benar_benar_jalan(df, tmp_path, monkeypatch):
    df.to_csv(tmp_path / "d.csv", index=False)
    monkeypatch.chdir(tmp_path)
    nb = json.loads(notebook("d.csv", "berhenti", "klasifikasi", ["decision_tree"], {"buang": BUANG}))
    ruang = {}
    for s in nb["cells"]:
        if s["cell_type"] == "code":
            exec("".join(s["source"]), ruang)
    assert (tmp_path / "model.joblib").exists()


def _kontrak(**aturan):
    kolom = [{"nama": "a", "tipe": "teks", "wajib": False, "tingkat": "tolak", **aturan}, {"nama": "b", "tipe": "teks"}]
    return {"nama": "x", "versi": "1.0.0", "status": "aktif", "tabel": {}, "kolom": kolom}


@pytest.mark.parametrize("isi, aturan", [
    (b"a,b\n1,x\n2,x\n,x\n", {"nilai_sah": ["1", "2"]}),
    (b"a,b\n100,x\n200,x\n,x\n", {"pola": r"\d{3}"}),
    (b"a,b\n1,x\n0,x\n,x\n", {"tipe": "boolean"}),
])
def test_angka_dengan_sel_kosong_tetap_lolos(isi, aturan):
    assert periksa_kontrak(baca_csv(isi), _kontrak(**aturan))["temuan"] == []


def test_nilai_tak_hingga_ditolak():
    h = periksa_kontrak(baca_csv(b"a,b\ninf,x\n1,x\n"), _kontrak(tipe="desimal"))
    assert h["temuan"][0]["aturan"] == "tipe" and h["temuan"][0]["contoh_baris"] == [2]


@pytest.mark.parametrize("isi, baris", [
    (b"a,b\n1,x\n9,x\n", 3),
    (b"a,b\n1,x\n\n9,x\n", 4),
    (b"a,b\r\n1,x\r\n\r\n\r\n9,x\r\n\r\n", 5),
    (b'a,b\n1,"x\ny"\n9,x\n', 3),
])
def test_nomor_baris_menghitung_baris_kosong(isi, baris):
    h = periksa_kontrak(baca_csv(isi), _kontrak(nilai_sah=["1"]))
    assert h["temuan"][0]["contoh_baris"] == [baris]


def test_usulan_tidak_memuat_isi_kolom_pribadi():
    k = usulkan_kontrak(baca_csv(b"no_hp,kota\n0811,Surabaya\n0812,Medan\n"), "x")
    assert k["kolom"][0]["data_pribadi"] and "0811" not in json.dumps(k)
    assert k["kolom"][1]["nilai_sah"] == ["Medan", "Surabaya"]


@pytest.mark.parametrize("kolom, tabel, versi", [
    ({"tingkat": "tolak"}, {"min_baris": 1}, "2.0.0"),
    ({"data_pribadi": True}, {"min_baris": 1}, "1.1.0"),
    ({}, {"min_baris": 100}, "2.0.0"),
    ({}, {"min_baris": 0}, "1.1.0"),
])
def test_perubahan_tingkat_dan_tabel_menaikkan_versi(kolom, tabel, versi):
    lama = {"versi": "1.0.0", "tabel": {"min_baris": 1}, "kolom": [{"nama": "a", "tipe": "teks", "tingkat": "peringatan"}]}
    baru = {**lama, "tabel": tabel, "kolom": [{**lama["kolom"][0], **kolom}]}
    assert bandingkan_kontrak(lama, baru)["versi_usulan"] == versi
