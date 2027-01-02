import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

AKAR = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(AKAR / "mesin")]

from racik_mesin.data import DataTidakSah, baca_csv  # noqa: E402
from racik_mesin.model import cek_kebocoran, latih, prediksi, sarankan_latihan  # noqa: E402

N = 300


@pytest.fixture
def df():
    r = np.random.default_rng(1)
    d = pd.DataFrame({"x": r.normal(size=N), "z": r.normal(size=N), "k": r.choice(list("abc"), N), "g": r.integers(0, 40, N)})
    d["t"] = (d.x + r.normal(size=N) * 0.5 > 0).astype(int)
    d["r"] = d.x * 3 + r.normal(size=N)
    d["tgl"] = pd.date_range("2025-01-01", periods=N).strftime("%d/%m/%Y")
    return d


def klas(d, **cfg):
    cfg.setdefault("buang", ["r", "tgl", "g"])
    return latih(d, "t", "klasifikasi", ["logistic_regression"], cfg)


def test_saran_data_contoh():
    s = sarankan_latihan(baca_csv((AKAR / "contoh-data" / "pelanggan.csv").read_bytes()), "berhenti")
    assert s["tugas"] == "klasifikasi"
    assert [b["kolom"] for b in s["buang"]] == ["id_pelanggan", "tanggal_daftar", "alasan_berhenti"]


def test_saran_regresi_pribadi_dan_harga_unik(df):
    d = df.assign(no_hp=range(N), harga=(np.random.default_rng(2).permutation(10**7)[:N]), urut=range(1, N + 1))
    s = sarankan_latihan(d, "r")
    buang = [b["kolom"] for b in s["buang"]]
    assert s["tugas"] == "regresi" and {"no_hp", "urut", "tgl"} <= set(buang) and "harga" not in buang and "x" not in buang


def test_target_tanggal_ditolak(df):
    with pytest.raises(DataTidakSah, match="tanggal"):
        sarankan_latihan(df, "tgl")


def test_nama_kelas_tetap_bulat_walau_ada_target_kosong(df):
    df.loc[:4, "t"] = np.nan
    hasil, pipa = klas(df)
    assert hasil["kelas"] == ["0", "1"] and hasil["baris"]["target_kosong"] == 5
    assert set(prediksi(pipa, hasil["fitur"], df)["prediksi"]) <= {"0", "1"}


def test_tak_hingga_dan_kolom_kosong_tidak_menggagalkan(df):
    df.loc[3, "x"] = np.inf
    hasil, _ = klas(df.assign(kosong=np.nan))
    assert "kosong" not in hasil["fitur"]


@pytest.mark.parametrize("ubah, cfg, pesan", [
    (lambda d: d.head(12), {}, "minimal 20"),
    (lambda d: d.assign(t=1), {}, "dua kelas"),
    (lambda d: d.assign(t=(np.arange(N) > 150).astype(int)), {"buang": ["r", "g"], "split": "waktu", "kolom_waktu": "tgl"}, "satu kelas"),
    (lambda d: d.assign(g=d.g.where(d.g > 3)), {"buang": ["r", "tgl"], "split": "grup", "kolom_grup": "g"}, "sel kosong"),
    (lambda d: d, {"buang": ["zzz"]}, "zzz"),
])
def test_kondisi_sulit_memberi_pesan_jelas(df, ubah, cfg, pesan):
    with pytest.raises(DataTidakSah, match=pesan):
        klas(ubah(df), **cfg)


def test_split_waktu_dan_grup(df):
    assert klas(df, buang=["r", "g"], split="waktu", kolom_waktu="tgl")[0]["baris"]["uji"] == 60
    assert klas(df, buang=["r", "tgl"], split="grup", kolom_grup="g")[0]["pemenang"] == "logistic_regression"


def test_prediksi_angka_rusak_menyebut_baris(df):
    hasil, pipa = klas(df)
    d = df.head(5).assign(x=["1", "abc", None, "2", "3"])
    with pytest.raises(DataTidakSah, match="x harus berisi angka. Periksa baris 3"):
        prediksi(pipa, hasil["fitur"], d)
    assert len(prediksi(pipa, hasil["fitur"], d.drop(1))) == 4


def test_peringatan_saat_model_tidak_berguna(df):
    d = df.assign(t=np.random.default_rng(5).choice(["a", "b"], N, p=[0.95, 0.05]))
    assert any("10 persen" in p for p in klas(d, lipatan=3)[0]["peringatan"])


def test_kebocoran_target_salah(df):
    with pytest.raises(DataTidakSah):
        cek_kebocoran(df, "k", "regresi")
