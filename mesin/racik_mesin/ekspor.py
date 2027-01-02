"""Ekspor CSV aman dan notebook yang bisa dijalankan ulang."""
from __future__ import annotations

import json

import pandas as pd


def csv_aman(df: pd.DataFrame) -> str:
    """Cegah formula injection saat CSV dibuka di Excel. Angka negatif tidak diubah."""
    def bersih(v):
        return "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v
    out = df.copy()
    for c in out.columns:
        if not pd.api.types.is_numeric_dtype(out[c]):
            out[c] = out[c].map(bersih)
    out.columns = [bersih(str(c)) for c in out.columns]
    return out.to_csv(index=False)


def notebook(nama_file: str, target: str, tugas: str, algoritma: list[str], cfg: dict, desimal: str = ".") -> str:
    def sel(jenis, teks):
        s = {"cell_type": jenis, "metadata": {}, "source": teks.splitlines(True)}
        return s if jenis == "markdown" else {**s, "outputs": [], "execution_count": None}
    sel_kode = [
        sel("markdown", "# Eksperimen RacikData\nLetakkan folder `racik_mesin` dan file data di folder yang sama dengan notebook ini.\n"),
        sel("code", "# !pip install pandas==3.0.2 scikit-learn==1.8.0 joblib==1.5.3\n"
                    "import json\nfrom pathlib import Path\nimport joblib\n"
                    "from racik_mesin.data import baca_csv\nfrom racik_mesin.model import cek_kebocoran, latih\n"),
        sel("code", f"df = baca_csv(Path({nama_file!r}).read_bytes(), desimal={desimal!r})\ndf.head()\n"),
        sel("code", f"cek_kebocoran(df, {target!r}, {tugas!r})\n"),
        sel("code", f"cfg = {cfg!r}\nhasil, pipa = latih(df, {target!r}, {tugas!r}, {algoritma!r}, cfg)\n"
                    "print(json.dumps({k: hasil[k] for k in ('papan', 'pemenang', 'uji', 'uji_dasar')}, indent=2))\n"),
        sel("code", "joblib.dump({'pipeline': pipa, 'fitur': hasil['fitur']}, 'model.joblib')\n"),
    ]
    for i, s in enumerate(sel_kode):
        s["id"] = f"sel-{i}"
    return json.dumps({"cells": sel_kode, "metadata": {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}},
                       "nbformat": 4, "nbformat_minor": 5}, ensure_ascii=False, indent=1)
