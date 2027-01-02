"""Resep pembersihan: daftar langkah yang bisa diulang. Data masukan tidak pernah diubah.

Mengisi dengan median atau modus sengaja tidak ada di sini, karena harus dipelajari dari data latih saja.
"""
from __future__ import annotations

import re
import warnings
from difflib import SequenceMatcher

import numpy as np
import pandas as pd

from .data import BATAS_BARIS, DataTidakSah, nomor_baris, tebak_tipe
from .kontrak import POLA_PRIBADI, _sebagai_teks

MAKS_LANGKAH = 50
SINGKATAN = {
    "jatim": "jawa timur", "jateng": "jawa tengah", "jabar": "jawa barat", "dki": "dki jakarta",
    "diy": "di yogyakarta", "sumut": "sumatera utara", "sumbar": "sumatera barat", "sumsel": "sumatera selatan",
    "kalbar": "kalimantan barat", "kalteng": "kalimantan tengah", "kalsel": "kalimantan selatan",
    "kaltim": "kalimantan timur", "kaltara": "kalimantan utara", "sulut": "sulawesi utara",
    "sulteng": "sulawesi tengah", "sulsel": "sulawesi selatan", "sultra": "sulawesi tenggara",
    "sulbar": "sulawesi barat", "ntb": "nusa tenggara barat", "ntt": "nusa tenggara timur",
}
BENAR, SALAH = {"true", "1", "ya", "yes", "benar"}, {"false", "0", "tidak", "no", "salah"}
FORMAT_TANGGAL = {"iso": ("%Y-%m-%d", "%Y/%m/%d"), "hari_dulu": ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"),
                  "bulan_dulu": ("%m/%d/%Y", "%m-%d-%Y")}


def _rapikan(s: pd.Series) -> pd.Series:
    if pd.api.types.is_numeric_dtype(s):
        return s
    def satu(v):
        if not isinstance(v, str):
            return v
        v = re.sub(r"[ \t\u00a0]+", " ", v).strip()
        return v or np.nan
    return s.astype(object).map(satu, na_action="ignore")


def _angka(v: str, desimal: str) -> float:
    """Baca '1.250.000' atau 'Rp 1.250,50'. Pemisah ribuan harus tepat tiga angka."""
    v = re.sub(r"^(-?)\s*(?:rp|idr)\.?\s*", r"\1", str(v).strip(), flags=re.I)
    ribu = re.escape("." if desimal == "," else ",")
    if not re.fullmatch(rf"-?(?:\d{{1,3}}(?:{ribu}\d{{3}})+|\d+)(?:{re.escape(desimal)}\d+)?", v):
        return np.nan
    return float(v.replace("." if desimal == "," else ",", "").replace(desimal, "."))


def _ubah_tipe(s: pd.Series, langkah: dict) -> pd.Series:
    ke, teks = langkah["ke"], _sebagai_teks(s)
    if ke in ("bilangan_bulat", "desimal"):
        desimal = langkah.get("desimal", ".")
        if desimal not in (".", ","):
            raise DataTidakSah("Tanda desimal harus titik atau koma.")
        angka = s.astype(float) if pd.api.types.is_numeric_dtype(s) else teks.map(lambda v: _angka(v, desimal), na_action="ignore").astype(float)
        return angka.where(angka % 1 == 0) if ke == "bilangan_bulat" else angka
    if ke == "tanggal":
        format_ = FORMAT_TANGGAL.get(langkah.get("format", "iso"))
        if not format_:
            raise DataTidakSah("Format tanggal tidak dikenal.")
        hasil = pd.Series(pd.NaT, index=s.index, dtype="datetime64[s]")
        for f in format_:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                hasil = hasil.fillna(pd.to_datetime(teks, format=f, errors="coerce").astype("datetime64[s]"))
        return hasil.dt.strftime("%Y-%m-%d").astype(object).where(hasil.notna(), np.nan)
    if ke == "boolean":
        kecil = teks.astype(object).map(lambda v: str(v).strip().lower(), na_action="ignore")
        return kecil.map({**{b: "true" for b in BENAR}, **{b: "false" for b in SALAH}})
    raise DataTidakSah(f"Tipe {ke} tidak bisa dipakai di resep.")


def _kolom(df: pd.DataFrame, nama, nomor: int) -> list[str]:
    daftar = list(df.columns) if nama is None else [nama] if isinstance(nama, str) else list(nama)
    hilang = [c for c in daftar if c not in df.columns]
    if hilang or not daftar:
        raise DataTidakSah(f"Langkah {nomor}: kolom {', '.join(hilang) or 'belum dipilih'} tidak ditemukan.")
    return daftar


def terapkan_resep(df: pd.DataFrame, resep: list[dict]) -> tuple[pd.DataFrame, list[dict]]:
    """Mengembalikan data baru dan laporan tiap langkah. Nomor baris mengacu ke data sebelum resep."""
    if len(resep) > MAKS_LANGKAH:
        raise DataTidakSah(f"Maksimal {MAKS_LANGKAH} langkah.")
    asal = np.array(nomor_baris(df))
    d = df.copy().reset_index(drop=True)
    d.attrs = {}
    laporan = []
    for no, langkah in enumerate(resep, 1):
        jenis, sebelum = langkah.get("jenis"), d
        d, buang, gagal = d.copy(), np.zeros(len(d), dtype=bool), np.zeros(len(d), dtype=bool)
        if jenis == "rapikan_spasi":
            for c in _kolom(d, langkah.get("kolom"), no):
                d[c] = _rapikan(d[c])
        elif jenis == "ubah_tipe":
            for c in _kolom(d, langkah.get("kolom"), no):
                d[c] = _ubah_tipe(sebelum[c], langkah)
                gagal |= (sebelum[c].notna() & d[c].isna()).to_numpy()
        elif jenis == "isi_kosong":
            nilai = langkah.get("nilai")
            if nilai is None or str(nilai).strip() == "":
                raise DataTidakSah(f"Langkah {no}: nilai pengganti belum diisi.")
            for c in _kolom(d, langkah.get("kolom"), no):
                if pd.api.types.is_numeric_dtype(d[c]) and d[c].notna().any():
                    angka = _angka(str(nilai), langkah.get("desimal", "."))
                    if np.isnan(angka):
                        raise DataTidakSah(f"Langkah {no}: {c} berisi angka, jadi penggantinya juga harus angka.")
                    d[c] = d[c].fillna(angka)
                else:
                    d[c] = d[c].astype(object).where(d[c].notna(), str(nilai))
        elif jenis == "hapus_baris_kosong":
            buang = d[_kolom(d, langkah.get("kolom"), no)].isna().any(axis=1).to_numpy()
        elif jenis == "hapus_duplikat":
            buang = d.duplicated(subset=_kolom(d, langkah.get("kolom"), no), keep="first").to_numpy()
        elif jenis == "seragamkan":
            peta = {str(a): str(b) for a, b in (langkah.get("peta") or {}).items()}
            if not peta or any(not b.strip() for b in peta.values()):
                raise DataTidakSah(f"Langkah {no}: daftar penggantian belum lengkap.")
            for c in _kolom(d, langkah.get("kolom"), no):
                d[c] = _sebagai_teks(d[c]).map(lambda v: peta.get(v, v), na_action="ignore")
        else:
            raise DataTidakSah(f"Langkah {no}: jenis {jenis} tidak dikenal.")
        sel, baris_beda = 0, np.zeros(len(d), dtype=bool)
        if jenis not in ("hapus_baris_kosong", "hapus_duplikat"):
            for c in _kolom(d, langkah.get("kolom"), no):
                if d[c].equals(sebelum[c]):
                    continue
                a, b = (_sebagai_teks(x[c]).astype(object).fillna("\0") for x in (sebelum, d))
                beda = (a != b).to_numpy()
                sel += int(beda.sum())
                baris_beda |= beda
        laporan.append({"langkah": no, "jenis": jenis, "sel_berubah": sel,
                        "baris_dihapus": int(buang.sum()), "gagal": int(gagal.sum()),
                        "contoh_berubah": asal[baris_beda][:5].tolist(),
                        "contoh_dihapus": asal[buang][:50].tolist(), "contoh_gagal": asal[gagal][:5].tolist()})
        if buang.any():
            d, asal = d[~buang].reset_index(drop=True), asal[~buang]
        if d.empty:
            raise DataTidakSah(f"Langkah {no} menghapus semua baris, jadi dibatalkan.")
    return d, laporan


def ke_csv(df: pd.DataFrame) -> bytes:
    """Byte untuk versi data baru. Bukan untuk diunduh, pakai csv_aman untuk unduhan."""
    if len(df) > BATAS_BARIS:
        raise DataTidakSah("Hasil melebihi batas baris.")
    out = df.copy()
    for c in out.columns:
        s = out[c]
        if pd.api.types.is_float_dtype(s) and s.notna().any() and np.isfinite(s.dropna()).all() and (s.dropna() % 1 == 0).all():
            out[c] = s.astype("Int64")
    return out.to_csv(index=False, lineterminator="\n").encode("utf-8")


def _kunci(v: str) -> str:
    k = re.sub(r"[^\w]+", " ", v.casefold()).strip()
    return SINGKATAN.get(k, k)


def _mirip(s: pd.Series) -> dict:
    """Peta penggantian ke bentuk yang paling sering muncul. Hanya saran."""
    jumlah = _sebagai_teks(s).dropna().value_counts()
    nilai = sorted(jumlah.index, key=lambda v: (-jumlah[v], v))
    wakil, peta = [], {}
    for v in nilai:
        for w in wakil:
            a, b = _kunci(v), _kunci(w)
            typo = min(len(a), len(b)) >= 5 and re.findall(r"\d+", a) == re.findall(r"\d+", b) and SequenceMatcher(None, a, b).ratio() >= 0.9
            if a and (a == b or typo):
                peta[v] = w
                break
        else:
            wakil.append(v)
    return peta


def sarankan_resep(df: pd.DataFrame) -> list[dict]:
    """Saran berurutan. Tidak ada yang dijalankan sebelum pengguna setuju."""
    saran = []
    def tambah(langkah, alasan, jumlah):
        saran.append({"langkah": langkah, "alasan": alasan, "jumlah": int(jumlah)})
    bersih, lap = terapkan_resep(df, [{"jenis": "rapikan_spasi", "kolom": None}])
    if lap[0]["sel_berubah"]:
        tambah({"jenis": "rapikan_spasi", "kolom": None}, "Ada spasi berlebih di awal, akhir, atau tengah teks.", lap[0]["sel_berubah"])
    for c in bersih.columns:
        s = bersih[c]
        isi = s.dropna()
        if isi.empty or pd.api.types.is_numeric_dtype(s) or pd.api.types.is_bool_dtype(s) or POLA_PRIBADI.search(c):
            continue
        teks = isi.astype(str)
        if teks.str.fullmatch(r"0\d+").any():
            continue
        cocok = {d: teks.map(lambda v, d=d: _angka(v, d)).notna().mean() for d in (",", ".")}
        terbaik = max(cocok, key=cocok.get)
        if cocok[terbaik] >= 0.9:
            if cocok[","] == cocok["."]:
                alasan = f"{c} tampak berisi angka. Pastikan dulu tanda desimalnya titik atau koma."
            else:
                alasan = f"{c} tampak berisi angka, tetapi terbaca sebagai teks."
            tambah({"jenis": "ubah_tipe", "kolom": c, "ke": "desimal", "desimal": terbaik}, alasan, len(teks))
            continue
        if teks.str.fullmatch(r"\d{1,2}[-/.]\d{1,2}[-/.]\d{4}").mean() >= 0.9:
            bagian = teks.str.extract(r"^(\d{1,2})[-/.](\d{1,2})").astype(float)
            hari, bulan = (bagian[0] > 12).any(), (bagian[1] > 12).any()
            if hari and bulan:
                continue
            alasan = f"{c} bisa diseragamkan menjadi format tahun-bulan-hari."
            if not hari and not bulan:
                alasan = f"{c} tampak berisi tanggal. Urutan hari dan bulan tidak bisa dipastikan, jadi periksa dulu."
            tambah({"jenis": "ubah_tipe", "kolom": c, "ke": "tanggal", "format": "bulan_dulu" if bulan else "hari_dulu"}, alasan, len(teks))
            continue
        if teks.nunique() <= 50 and tebak_tipe(s) in ("kategori", "teks"):
            peta = _mirip(s)
            if peta:
                tambah({"jenis": "seragamkan", "kolom": c, "peta": peta}, f"{c} punya penulisan yang mirip. Periksa apakah artinya memang sama.", teks.isin(list(peta)).sum())
    if bersih.duplicated().any():
        tambah({"jenis": "hapus_duplikat", "kolom": None}, "Ada baris yang sama persis di semua kolom.", bersih.duplicated().sum())
    return saran
