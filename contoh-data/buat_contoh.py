"""Membuat data contoh SINTETIS dengan masalah yang sengaja ditanam. Bukan data nyata."""
from pathlib import Path

import numpy as np
import pandas as pd


def buat(n=1200, benih=7):
    r = np.random.default_rng(benih)
    lama = r.integers(1, 60, n)
    biaya = np.round(r.normal(180, 60, n).clip(40, 420), 1)
    keluhan = r.poisson(1.1, n)
    paket = r.choice(["Dasar", "Plus", "Pro"], n, p=[0.5, 0.3, 0.2])
    kota = r.choice(["Surabaya", "Jakarta", "Bandung", "Medan"], n)
    logit = 0.4 - 0.07 * lama + 0.008 * biaya + 0.9 * keluhan - 0.8 * (paket == "Pro")
    asli = np.where(r.random(n) < 1 / (1 + np.exp(-2 * (logit - 0.6))), "ya", "tidak")
    label = asli.copy()
    salah = r.choice(n, 40, replace=False)
    label[salah] = np.where(asli[salah] == "ya", "tidak", "ya")
    df = pd.DataFrame({
        "id_pelanggan": [f"P{i:05d}" for i in range(n)],
        "tanggal_daftar": (pd.Timestamp("2025-01-01") + pd.to_timedelta(r.integers(0, 600, n), unit="D")).strftime("%Y-%m-%d"),
        "kota": kota, "paket": paket, "lama_bulan": lama, "biaya_ribu": biaya, "jumlah_keluhan": keluhan,
        "alasan_berhenti": np.where(label == "ya", r.choice(["harga", "layanan"], n), "tidak ada"),
        "berhenti": label,
    })
    df.loc[r.choice(n, 60, replace=False), "biaya_ribu"] = np.nan
    return df, sorted(int(i) + 2 for i in salah)


if __name__ == "__main__":
    sini = Path(__file__).parent
    df, _ = buat()
    df.to_csv(sini / "pelanggan.csv", index=False)
    baru = df.drop(columns="berhenti").head(50).copy()
    baru["id_pelanggan"] = [f"P{i:05d}" for i in range(9000, 9050)]
    baru.loc[baru.index[3], "paket"] = "Premium"
    baru.loc[baru.index[7], "lama_bulan"] = -4
    baru.loc[baru.index[9], "id_pelanggan"] = "P09000"
    baru.to_csv(sini / "pelanggan_baru_bermasalah.csv", index=False)
