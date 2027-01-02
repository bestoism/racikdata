"""Membaca CSV dan membuat profil data."""
from __future__ import annotations

import csv
import io
import warnings

import pandas as pd

BATAS_BARIS = 50_000
BATAS_KOLOM = 200
TIPE = ("teks", "bilangan_bulat", "desimal", "tanggal", "boolean", "kategori")


class DataTidakSah(ValueError):
    """Kesalahan yang pesannya aman ditampilkan ke pengguna."""


def _nomor_catatan(teks: str, pemisah: str) -> list[int]:
    """Nomor catatan di file untuk tiap baris data. Judul = 1, baris kosong ikut dihitung."""
    isi = [i for i, r in enumerate(csv.reader(io.StringIO(teks, newline=""), delimiter=pemisah), 1)
           if r and not (len(r) == 1 and not r[0].strip())]
    return isi[1:]


def nomor_baris(df: pd.DataFrame) -> list[int]:
    """Nomor baris untuk ditampilkan. Berubah menjadi urutan biasa jika tabel sudah diolah."""
    asal = df.attrs.get("nomor_baris")
    return asal if asal and len(asal) == len(df) else list(range(2, len(df) + 2))


def baca_csv(isi: bytes, desimal: str = ".") -> pd.DataFrame:
    if not isi.strip():
        raise DataTidakSah("File kosong.")
    for enc in ("utf-8-sig", "cp1252"):
        try:
            teks = isi.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise DataTidakSah("Encoding file tidak dikenali. Simpan ulang sebagai CSV UTF-8.")
    try:
        pemisah = csv.Sniffer().sniff(teks[:20_000], delimiters=",;\t|").delimiter
    except csv.Error:
        pemisah = ","
    try:
        # Nomor HP, NIK, atau kode seperti 007 harus tetap teks supaya nol di depan tidak hilang.
        mentah = pd.read_csv(io.StringIO(teks), sep=pemisah, dtype=str)
        if not isinstance(mentah.index, pd.RangeIndex):
            raise DataTidakSah("Baris data punya kolom lebih banyak dari judulnya. Periksa pemisah di akhir baris.")
        kode = {c: str for c in mentah if mentah[c].str.fullmatch(r"\s*0\d+\s*").fillna(False).any()}
        df = pd.read_csv(io.StringIO(teks), sep=pemisah, decimal=desimal, dtype=kode)
    except (pd.errors.ParserError, pd.errors.EmptyDataError) as e:
        raise DataTidakSah(f"CSV tidak bisa dibaca: {e}") from e
    df.columns = [str(c).strip() for c in df.columns]
    if df.columns.duplicated().any():
        raise DataTidakSah("Ada nama kolom yang sama.")
    if df.empty:
        raise DataTidakSah("File hanya berisi judul kolom, tidak ada baris data.")
    if len(df) > BATAS_BARIS:
        raise DataTidakSah(f"Maksimal {BATAS_BARIS} baris, file ini {len(df)} baris.")
    if df.shape[1] > BATAS_KOLOM:
        raise DataTidakSah(f"Maksimal {BATAS_KOLOM} kolom, file ini {df.shape[1]} kolom.")
    try:
        nomor = _nomor_catatan(teks, pemisah)
    except csv.Error:
        nomor = []
    # Disimpan hanya jika ada baris kosong, supaya kasus biasa tetap ringan.
    if len(nomor) == len(df) and nomor[-1] != len(df) + 1:
        df.attrs["nomor_baris"] = nomor
    return df


def baca_tanggal(s: pd.Series) -> pd.Series:
    """Satu kolom dibaca dengan satu urutan: yang paling banyak cocok. Jika seri, hari dulu."""
    teks = s.map(lambda v: str(v).strip(), na_action="ignore").astype(object)
    baku = teks.str.replace(r"^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})", r"\1-\2-\3", regex=True)
    hasil = None
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for urutan in ("%Y-%m-%d", "%d-%m-%Y", "%m-%d-%Y", "%d-%m-%y", "%m-%d-%y"):
            inti = pd.to_datetime(baku.str.extract(r"^([\d-]+)(?:[T ].*)?$")[0], format=urutan, errors="coerce")
            if hasil is None or inti.notna().sum() > hasil.notna().sum():
                hasil = inti
        # Jam yang salah tetap membuat nilainya tidak sah.
        jam = baku.str.extract(r"^[\d-]+[T ](.+)$")[0]
        waktu = pd.to_datetime("2000-01-01T" + jam.str.strip(), format="ISO8601", errors="coerce", utc=True)
        geser = (waktu - pd.Timestamp("2000-01-01", tz="UTC")).where(jam.notna(), pd.Timedelta(0))
        hasil = hasil + geser
        if not hasil.notna().any():
            hasil = pd.to_datetime(teks, errors="coerce")
    return hasil


def tebak_tipe(s: pd.Series) -> str:
    isi = s.dropna()
    if isi.empty:
        return "teks"
    if pd.api.types.is_bool_dtype(isi):
        return "boolean"
    if pd.api.types.is_integer_dtype(isi):
        return "bilangan_bulat"
    if pd.api.types.is_float_dtype(isi):
        # kolom bulat yang punya data kosong terbaca float oleh pandas
        return "bilangan_bulat" if (isi % 1 == 0).all() else "desimal"
    teks = isi.astype(str)
    if teks.str.match(r"^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}").mean() > 0.9:
        if baca_tanggal(teks).notna().mean() > 0.9:
            return "tanggal"
    return "kategori" if teks.nunique() <= max(20, 0.05 * len(teks)) else "teks"


def profil(df: pd.DataFrame) -> dict:
    kolom = []
    for c in df.columns:
        s, tipe = df[c], tebak_tipe(df[c])
        k = {
            "nama": c, "tipe": tipe, "kosong": int(s.isna().sum()),
            "kosong_persen": round(float(s.isna().mean() * 100), 2),
            "unik": int(s.nunique()),
        }
        if tipe in ("bilangan_bulat", "desimal"):
            q1, q2, q3 = (float(v) for v in s.quantile([0.25, 0.5, 0.75]))
            jarak = 1.5 * (q3 - q1)
            k |= {
                "min": float(s.min()), "maks": float(s.max()), "rata_rata": float(s.mean()),
                "median": q2, "pencilan": int(((s < q1 - jarak) | (s > q3 + jarak)).sum()),
            }
        else:
            k["teratas"] = {str(a): int(b) for a, b in s.value_counts().head(5).items()}
        kolom.append(k)
    return {"baris": len(df), "jumlah_kolom": df.shape[1],
            "duplikat": int(df.duplicated().sum()), "kolom": kolom}
