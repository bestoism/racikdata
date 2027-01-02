import sys
from pathlib import Path

import pandas as pd
import pytest

AKAR = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(AKAR / "mesin")]

from racik_mesin.data import DataTidakSah, baca_csv, baca_tanggal  # noqa: E402
from racik_mesin.kontrak import periksa_kontrak, usulkan_kontrak  # noqa: E402
from racik_mesin.resep import ke_csv, sarankan_resep, terapkan_resep  # noqa: E402

KOTOR = (
    "id,provinsi,harga,tanggal,hp,kode\n"
    "1, Jawa Timur ,Rp 1.250.000,31/12/2025,0811,007\n"
    "2,Jatim,\"2.500,50\",01/02/2026,0812,012\n"
    "3,jawa timur,750,15/03/2026,0813,100\n"
    "3,jawa timur,750,15/03/2026,0813,100\n"
    "4,Jawa Tmur,,,0814,\n"
    "5,Bali,abc,16/03/2026,,001\n"
).encode()


def satu(isi, *langkah):
    return terapkan_resep(baca_csv(isi), list(langkah))


def test_data_asal_tidak_berubah_dan_hasil_tetap():
    df = baca_csv(KOTOR)
    salinan = df.copy()
    resep = [{"jenis": "rapikan_spasi", "kolom": None}, {"jenis": "hapus_duplikat", "kolom": None}]
    a, b = (ke_csv(terapkan_resep(df, resep)[0]) for _ in range(2))
    pd.testing.assert_frame_equal(df, salinan)
    assert a == b


def test_nol_di_depan_bertahan_bolak_balik():
    d = baca_csv(ke_csv(satu(KOTOR, {"jenis": "rapikan_spasi", "kolom": None})[0]))
    assert d["hp"].iloc[0] == "0811" and d["kode"].tolist()[:3] == ["007", "012", "100"]


def test_angka_rupiah_dan_yang_gagal_dilaporkan():
    d, lap = satu(KOTOR, {"jenis": "ubah_tipe", "kolom": "harga", "ke": "desimal", "desimal": ","})
    assert d["harga"].tolist()[:3] == [1250000.0, 2500.5, 750.0]
    assert lap[0]["gagal"] == 1 and lap[0]["contoh_gagal"] == [7]


@pytest.mark.parametrize("nilai, desimal, hasil", [
    ("1.5", ".", 1.5), ("1.250", ",", 1250), ("-3,25", ",", -3.25), ("-Rp 2.000", ",", -2000), ("Rp2.000", ",", 2000)])
def test_gaya_angka(nilai, desimal, hasil):
    d, _ = satu(f'a,b\n"{nilai}",x\nq,x\n'.encode(), {"jenis": "ubah_tipe", "kolom": "a", "ke": "desimal", "desimal": desimal})
    assert d["a"].iloc[0] == hasil


@pytest.mark.parametrize("nilai", ["1.25", "1.2500", "12 34", "1,2,3"])
def test_angka_meragukan_tidak_ditebak(nilai):
    d, lap = satu(f'a,b\n"{nilai}",x\nq,x\n'.encode(), {"jenis": "ubah_tipe", "kolom": "a", "ke": "desimal", "desimal": ","})
    assert pd.isna(d["a"].iloc[0]) and lap[0]["gagal"] == 2


def test_tanggal():
    d, lap = satu(KOTOR, {"jenis": "ubah_tipe", "kolom": "tanggal", "ke": "tanggal", "format": "hari_dulu"})
    assert d["tanggal"].tolist()[:2] == ["2025-12-31", "2026-02-01"] and lap[0]["gagal"] == 0


def test_boolean():
    d, lap = satu(b"a,b\nYa,1\ntidak,2\nmungkin,3\n", {"jenis": "ubah_tipe", "kolom": "a", "ke": "boolean"})
    assert d["a"].tolist()[:2] == ["true", "false"] and lap[0]["contoh_gagal"] == [4]


def test_nomor_baris_setelah_penghapusan_tetap_mengacu_data_awal():
    _, lap = satu(b"a,b\n1,x\n1,x\n\n2,\n3,y\n", {"jenis": "hapus_duplikat", "kolom": None}, {"jenis": "hapus_baris_kosong", "kolom": "b"})
    assert lap[0]["contoh_dihapus"] == [3] and lap[1]["contoh_dihapus"] == [5]


def test_isi_kosong():
    d, lap = satu(b"a,b\n1,x\n,\n", {"jenis": "isi_kosong", "kolom": "a", "nilai": "0"}, {"jenis": "isi_kosong", "kolom": "b", "nilai": "tidak ada"})
    assert d["a"].tolist() == [1, 0] and d["b"].tolist() == ["x", "tidak ada"]
    assert [x["sel_berubah"] for x in lap] == [1, 1]


@pytest.mark.parametrize("langkah", [
    {"jenis": "aneh"}, {"jenis": "rapikan_spasi", "kolom": "zzz"}, {"jenis": "isi_kosong", "kolom": "a", "nilai": "teks"},
    {"jenis": "isi_kosong", "kolom": "a", "nilai": ""}, {"jenis": "seragamkan", "kolom": "b", "peta": {}},
    {"jenis": "hapus_baris_kosong", "kolom": "c"}, {"jenis": "ubah_tipe", "kolom": "a", "ke": "teks"}])
def test_langkah_salah_ditolak(langkah):
    with pytest.raises(DataTidakSah):
        satu(b"a,b,c\n1,x,\n,y,\n", langkah)


def test_saran():
    s = {(x["langkah"]["jenis"], x["langkah"].get("kolom")): x for x in sarankan_resep(baca_csv(KOTOR))}
    assert s[("seragamkan", "provinsi")]["langkah"]["peta"] == {"Jawa Timur": "jawa timur", "Jatim": "jawa timur", "Jawa Tmur": "jawa timur"}
    assert s[("ubah_tipe", "tanggal")]["langkah"]["format"] == "hari_dulu"
    assert ("hapus_duplikat", None) in s and ("rapikan_spasi", None) in s
    assert not any(k[1] in ("hp", "kode") for k in s)


def test_saran_tidak_menggabungkan_yang_berbeda():
    df = pd.DataFrame({"kelas": ["Paket 10", "Paket 11", "Kelas A", "Kelas B", "Jawa Timur", "Jawa Tengah", "aktif", "inaktif"]})
    assert sarankan_resep(df) == []


def test_saran_bisa_langsung_dijalankan():
    df = baca_csv(KOTOR)
    d, _ = terapkan_resep(df, [x["langkah"] for x in sarankan_resep(df)])
    assert len(d) == 5 and sarankan_resep(baca_csv(ke_csv(d))) == []


def test_contoh_transaksi_kotor():
    df = baca_csv((AKAR / "contoh-data" / "transaksi_kotor.csv").read_bytes())
    saran = sarankan_resep(df)
    assert [(x["langkah"]["jenis"], x["langkah"]["kolom"]) for x in saran] == [
        ("rapikan_spasi", None), ("seragamkan", "provinsi"), ("ubah_tipe", "nilai"), ("ubah_tipe", "tanggal"), ("hapus_duplikat", None)]
    d, lap = terapkan_resep(df, [x["langkah"] for x in saran])
    assert len(df) == 203 and len(d) == 200 and d["provinsi"].nunique() == 4
    assert [x["gagal"] for x in lap] == [0, 0, 2, 1, 0]


@pytest.mark.parametrize("isi, salah", [
    (["08/03/2026", "28/02/2026", "31/12/2026"], 0), (["01/02/2026", "31/02/2026", "28/02/2026"], 1),
    (["12/31/2026", "01/02/2026"], 0), (["2026-01-31", "2026/02/01"], 0), (["2026-01-31T10:00:00Z", "2026-02-01 08:30:15"], 0),
    (["2026-01-31T25:00:00", "2026-02-01T08:00:00"], 1), (["2026-13-01", "2026-01-01"], 1), (["5-1-26", "28-2-26"], 0), (["bukan", "2026-01-01"], 1)])
def test_tanggal_tidak_bergantung_baris_pertama(isi, salah):
    for urut in (isi, isi[::-1]):
        d = pd.DataFrame({"t": urut})
        h = periksa_kontrak(d, {"kolom": [{"nama": "t", "tipe": "tanggal", "tingkat": "tolak"}]})
        assert sum(x["jumlah"] for x in h["temuan"]) == salah


def test_kontrak_transaksi_kotor():
    df = baca_csv((AKAR / "contoh-data" / "transaksi_kotor.csv").read_bytes())
    k = usulkan_kontrak(df, "transaksi")
    assert next(x["tipe"] for x in k["kolom"] if x["nama"] == "tanggal") == "tanggal"
    h = periksa_kontrak(df, k)
    assert h["status"] == "ditolak" and [(x["kolom"], x["contoh_baris"]) for x in h["temuan"]] == [("tanggal", [61])]


def test_urutan_waktu_memakai_tanggal_indonesia_dan_jam():
    s = pd.Series(["08/03/2026", "28/02/2026", "01/04/2026"])
    assert baca_tanggal(s).argsort().tolist() == [1, 0, 2]
    s = pd.Series(["2026-01-01T10:00:00", "2026-01-01 08:30", "2026-01-01T16:00:00+07:00", None])
    assert baca_tanggal(s).iloc[:3].argsort().tolist() == [1, 2, 0]
