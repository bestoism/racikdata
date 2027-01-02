"""Kontrak data: usulkan aturan, periksa data, ekspor ke ODCS."""
from __future__ import annotations

import re
import warnings

import numpy as np
import pandas as pd

from .data import DataTidakSah, nomor_baris, tebak_tipe

POLA_PRIBADI = re.compile(r"(^|_|\s)(nama|name|email|e-mail|telp|telepon|hp|phone|nik|ktp|npwp|alamat|address)(_|\s|$)", re.I)
VERSI_ODCS = "v3.1.0"


def usulkan_kontrak(df: pd.DataFrame, nama: str) -> dict:
    """Draf dari data contoh. Pengguna WAJIB meninjau sebelum kontrak diaktifkan."""
    kolom = []
    for c in df.columns:
        s, tipe = df[c], tebak_tipe(df[c])
        a = {"nama": c, "tipe": tipe, "wajib": bool(s.notna().all()),
             "unik": bool(s.is_unique and s.notna().all() and tipe in ("teks", "bilangan_bulat")),
             "data_pribadi": bool(POLA_PRIBADI.search(c)), "tingkat": "tolak"}
        # Kontrak bisa tersimpan di cloud, jadi isi kolom pribadi tidak boleh menjadi daftar nilai.
        if tipe == "kategori" and not a["data_pribadi"]:
            a["nilai_sah"] = sorted(_sebagai_teks(s).dropna().unique().tolist())
        if tipe in ("bilangan_bulat", "desimal") and s.notna().any() and s.min() >= 0:
            a["min"] = 0
        kolom.append(a)
    return {"nama": nama, "versi": "1.0.0", "status": "draf", "tabel": {"min_baris": 1}, "kolom": kolom}


def _sebagai_teks(s: pd.Series) -> pd.Series:
    """Kolom bulat yang punya sel kosong terbaca 1.0 oleh pandas. Kembalikan menjadi 1."""
    if pd.api.types.is_float_dtype(s):
        isi = s.dropna()
        if np.isfinite(isi).all() and (isi % 1 == 0).all():
            return s.map(lambda v: str(int(v)), na_action="ignore")
    return s.map(str, na_action="ignore")


def _salah_tipe(s: pd.Series, tipe: str) -> pd.Series:
    isi = s.notna()
    if tipe in ("bilangan_bulat", "desimal"):
        angka = pd.to_numeric(s, errors="coerce")
        salah = isi & ~np.isfinite(angka)
        return salah | (isi & angka.notna() & (angka % 1 != 0)) if tipe == "bilangan_bulat" else salah
    if tipe == "tanggal":
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            return isi & pd.to_datetime(s, errors="coerce").isna()
    if tipe == "boolean":
        return isi & ~_sebagai_teks(s).astype(str).str.lower().isin(["true", "false", "0", "1", "ya", "tidak"])
    return pd.Series(False, index=s.index)


def periksa_kontrak(df: pd.DataFrame, kontrak: dict) -> dict:
    """Mengembalikan status dan daftar pelanggaran. Nomor baris mengikuti file CSV (judul = baris 1)."""
    temuan: list[dict] = []
    nomor = nomor_baris(df)

    def catat(kolom, aturan, salah, tingkat, pesan):
        n = int(salah.sum()) if isinstance(salah, pd.Series) else int(salah)
        if n:
            contoh = [nomor[i] for i in np.flatnonzero(salah.to_numpy(dtype=bool))[:5]] if isinstance(salah, pd.Series) else []
            temuan.append({"kolom": kolom, "aturan": aturan, "jumlah": n, "contoh_baris": contoh,
                           "tingkat": tingkat, "pesan": pesan})

    dikenal = {k["nama"] for k in kontrak["kolom"]}
    for c in df.columns:
        if c not in dikenal:
            catat(c, "kolom_tak_dikenal", 1, "peringatan", f"Kolom {c} tidak ada di kontrak.")
    for k in kontrak["kolom"]:
        c, t = k["nama"], k.get("tingkat", "tolak")
        if c not in df.columns:
            catat(c, "kolom_hilang", 1, t if k.get("wajib") else "peringatan", f"Kolom {c} tidak ditemukan.")
            continue
        s = df[c]
        if k.get("wajib"):
            catat(c, "wajib", s.isna(), t, f"{c} tidak boleh kosong.")
        salah = _salah_tipe(s, k["tipe"])
        catat(c, "tipe", salah, t, f"{c} harus bertipe {k['tipe']}.")
        if k.get("unik"):
            catat(c, "unik", s.notna() & s.duplicated(keep=False), t, f"{c} harus unik.")
        if k["tipe"] in ("bilangan_bulat", "desimal"):
            angka = pd.to_numeric(s, errors="coerce")
            if k.get("min") is not None:
                catat(c, "min", angka < k["min"], t, f"{c} minimal {k['min']}.")
            if k.get("maks") is not None:
                catat(c, "maks", angka > k["maks"], t, f"{c} maksimal {k['maks']}.")
        if k.get("nilai_sah"):
            catat(c, "nilai_sah", s.notna() & ~_sebagai_teks(s).isin([str(v) for v in k["nilai_sah"]]), t, f"{c} berisi nilai di luar daftar.")
        if k.get("pola"):
            try:
                cocok = _sebagai_teks(s).astype(str).str.fullmatch(k["pola"])
            except re.error as e:
                raise DataTidakSah(f"Pola untuk {c} tidak sah: {e}") from e
            catat(c, "pola", s.notna() & ~cocok.fillna(False).astype(bool), t, f"{c} tidak sesuai pola.")
    if len(df) < kontrak.get("tabel", {}).get("min_baris", 0):
        catat(None, "min_baris", 1, "tolak", f"Data kurang dari {kontrak['tabel']['min_baris']} baris.")
    tolak = any(x["tingkat"] == "tolak" for x in temuan)
    return {"status": "ditolak" if tolak else "peringatan" if temuan else "lolos", "temuan": temuan}


def bandingkan_kontrak(lama: dict, baru: dict) -> dict:
    """Perubahan 'merusak' mewajibkan kenaikan versi mayor."""
    a, b = ({k["nama"]: k for k in x["kolom"]} for x in (lama, baru))
    rusak, aman = [], []
    for n in a.keys() - b.keys():
        rusak.append(f"Kolom {n} dihapus")
    for n in b.keys() - a.keys():
        (rusak if b[n].get("wajib") else aman).append(f"Kolom {n} ditambahkan")
    for n in a.keys() & b.keys():
        p, q = a[n], b[n]
        if p["tipe"] != q["tipe"]:
            rusak.append(f"Tipe {n} berubah dari {p['tipe']} ke {q['tipe']}")
        for f in ("wajib", "unik"):
            if bool(p.get(f)) != bool(q.get(f)):
                (rusak if q.get(f) else aman).append(f"Aturan {f} pada {n} {'diaktifkan' if q.get(f) else 'dilepas'}")
        for f, ketat in (("min", lambda x, y: x is None or y > x), ("maks", lambda x, y: x is None or y < x)):
            x, y = p.get(f), q.get(f)
            if x != y:
                (rusak if y is not None and ketat(x, y) else aman).append(f"Batas {f} pada {n} berubah")
        x, y = p.get("nilai_sah"), q.get("nilai_sah")
        if x != y:
            ketat = bool(y) and (not x or bool(set(x) - set(y)))
            (rusak if ketat else aman).append(f"Daftar nilai {n} berubah")
        if p.get("pola") != q.get("pola"):
            (rusak if q.get("pola") else aman).append(f"Pola {n} berubah")
        x, y = p.get("tingkat", "tolak"), q.get("tingkat", "tolak")
        if x != y:
            (rusak if y == "tolak" else aman).append(f"Tingkat {n} berubah dari {x} ke {y}")
        if bool(p.get("data_pribadi")) != bool(q.get("data_pribadi")):
            aman.append(f"Tanda data pribadi pada {n} berubah")
    x, y = (k.get("tabel", {}).get("min_baris", 0) for k in (lama, baru))
    if x != y:
        (rusak if y > x else aman).append(f"Minimal baris berubah dari {x} ke {y}")
    mayor, minor, patch = (int(v) for v in lama["versi"].split("."))
    versi = f"{mayor + 1}.0.0" if rusak else f"{mayor}.{minor + 1}.0" if aman else f"{mayor}.{minor}.{patch}"
    return {"merusak": sorted(rusak), "aman": sorted(aman), "versi_usulan": versi}


def ke_odcs(kontrak: dict, id_kontrak: str) -> dict:
    """Bentuk Open Data Contract Standard. Simpan sebagai YAML di sisi pemanggil."""
    tipe = {"teks": "string", "kategori": "string", "bilangan_bulat": "integer",
            "desimal": "number", "tanggal": "date", "boolean": "boolean"}
    prop = []
    for k in kontrak["kolom"]:
        p = {"name": k["nama"], "logicalType": tipe[k["tipe"]], "required": bool(k.get("wajib")), "unique": bool(k.get("unik"))}
        if k.get("data_pribadi"):
            p["classification"] = "confidential"
        opsi = {}
        if k["tipe"] in ("bilangan_bulat", "desimal"):
            opsi |= {b: k[a] for a, b in (("min", "minimum"), ("maks", "maximum")) if k.get(a) is not None}
        if k.get("pola") and tipe[k["tipe"]] == "string":
            opsi["pattern"] = k["pola"]
        if opsi:
            p["logicalTypeOptions"] = opsi
        if k.get("nilai_sah"):
            p["quality"] = [{"type": "text", "description": "Nilai sah: " + ", ".join(k["nilai_sah"])}]
        prop.append(p)
    return {"apiVersion": VERSI_ODCS, "kind": "DataContract", "id": id_kontrak, "name": kontrak["nama"],
            "version": kontrak["versi"], "status": {"draf": "draft", "aktif": "active", "usang": "deprecated"}[kontrak["status"]],
            "schema": [{"name": "data", "logicalType": "object", "physicalType": "file", "properties": prop}]}
