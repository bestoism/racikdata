"""Latih, bandingkan, dan pakai model. Data uji hanya disentuh sekali, di akhir."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.cluster import DBSCAN, AgglomerativeClustering, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Lasso, LinearRegression, LogisticRegression, Ridge
from sklearn.metrics import (balanced_accuracy_score, confusion_matrix, f1_score, mean_absolute_error,
                             r2_score, root_mean_squared_error, silhouette_score)
from sklearn.mixture import GaussianMixture
from sklearn.model_selection import (GroupKFold, GroupShuffleSplit, KFold, StratifiedKFold, TimeSeriesSplit,
                                     cross_val_predict, cross_validate, train_test_split)
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC, SVR
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from .data import DataTidakSah, nomor_baris, tebak_tipe

ACAK = 42
KLASIFIKASI = {
    "dasar": lambda: DummyClassifier(strategy="most_frequent"),
    "logistic_regression": lambda: LogisticRegression(max_iter=1000),
    "knn": lambda: KNeighborsClassifier(),
    "naive_bayes": lambda: GaussianNB(),
    "svm": lambda: SVC(random_state=ACAK),
    "decision_tree": lambda: DecisionTreeClassifier(max_depth=8, random_state=ACAK),
    "random_forest": lambda: RandomForestClassifier(100, min_samples_leaf=2, random_state=ACAK),
}
REGRESI = {
    "dasar": lambda: DummyRegressor(strategy="median"),
    "linear": lambda: LinearRegression(),
    "ridge": lambda: Ridge(),
    "lasso": lambda: Lasso(max_iter=5000),
    "knn": lambda: KNeighborsRegressor(),
    "svr": lambda: SVR(),
    "decision_tree": lambda: DecisionTreeRegressor(max_depth=8, random_state=ACAK),
    "random_forest": lambda: RandomForestRegressor(100, min_samples_leaf=2, random_state=ACAK),
}


def _praproses(X: pd.DataFrame) -> ColumnTransformer:
    angka = [c for c in X if pd.api.types.is_numeric_dtype(X[c]) and not pd.api.types.is_bool_dtype(X[c])]
    lain = [c for c in X if c not in angka]
    return ColumnTransformer([
        ("angka", Pipeline([("isi", SimpleImputer(strategy="median")), ("skala", StandardScaler())]), angka),
        ("kategori", Pipeline([("isi", SimpleImputer(strategy="constant", fill_value="(kosong)")),
                               ("kode", OneHotEncoder(handle_unknown="ignore", max_categories=50, sparse_output=False))]), lain),
    ])


def _siapkan(X: pd.DataFrame) -> pd.DataFrame:
    X = X.copy()
    for c in X:
        if not pd.api.types.is_numeric_dtype(X[c]) or pd.api.types.is_bool_dtype(X[c]):
            X[c] = X[c].astype(object).where(X[c].notna(), np.nan).map(lambda v: v if v is np.nan else str(v))
    return X


def _skor(tugas: str, y, p) -> dict:
    if tugas == "klasifikasi":
        return {"f1_makro": float(f1_score(y, p, average="macro", zero_division=0)),
                "akurasi_seimbang": float(balanced_accuracy_score(y, p)), "akurasi": float(np.mean(np.asarray(y) == np.asarray(p)))}
    return {"mae": float(mean_absolute_error(y, p)), "rmse": float(root_mean_squared_error(y, p)), "r2": float(r2_score(y, p))}


def cek_kebocoran(df: pd.DataFrame, target: str, tugas: str) -> list[dict]:
    """Petunjuk, bukan vonis. Pengguna yang memutuskan membuang kolom."""
    temuan, d = [], df[df[target].notna()]
    for c in d.columns.drop(target):
        s = d[c]
        if tebak_tipe(s) in ("teks", "bilangan_bulat") and s.nunique() > 0.98 * len(s) and len(s) > 30:
            temuan.append({"kolom": c, "jenis": "mirip_id", "pesan": f"{c} hampir unik di setiap baris, mungkin ID."})
            continue
        X = _siapkan(d[[c]])
        pohon = (DecisionTreeClassifier if tugas == "klasifikasi" else DecisionTreeRegressor)(max_depth=4, random_state=ACAK)
        y = d[target].astype(str) if tugas == "klasifikasi" else d[target]
        if tugas == "klasifikasi" and y.value_counts().min() < 3:
            continue
        metrik = "balanced_accuracy" if tugas == "klasifikasi" else "r2"
        cv = StratifiedKFold(3, shuffle=True, random_state=ACAK) if tugas == "klasifikasi" else KFold(3, shuffle=True, random_state=ACAK)
        n = cross_validate(Pipeline([("pra", _praproses(X)), ("m", pohon)]), X, y, cv=cv, scoring=metrik)["test_score"].mean()
        if n > 0.97:
            temuan.append({"kolom": c, "jenis": "terlalu_sempurna", "skor": round(float(n), 3),
                           "pesan": f"{c} sendirian hampir bisa menebak target. Pastikan nilainya sudah diketahui sebelum target terjadi."})
    dup = int(d.drop(columns=target).duplicated().sum())
    if dup:
        temuan.append({"kolom": None, "jenis": "duplikat", "jumlah": dup, "pesan": f"{dup} baris punya fitur yang sama persis dan bisa masuk ke data latih sekaligus uji."})
    return temuan


def _bagi(X, y, tugas, cfg, grup, waktu):
    """Mengembalikan indeks latih, indeks uji, dan pembagi validasi silang."""
    jenis, uji, k, n = cfg.get("split", "acak"), cfg.get("porsi_uji", 0.2), cfg.get("lipatan", 5), np.arange(len(X))
    if not 0.1 <= uji <= 0.5 or not 2 <= k <= 10:
        raise DataTidakSah("Porsi uji harus 10 sampai 50 persen dan lipatan 2 sampai 10.")
    if jenis == "grup":
        if grup is None or grup.nunique() <= k:
            raise DataTidakSah("Split per grup butuh kolom grup dengan jumlah grup lebih banyak dari lipatan.")
        latih, tes = next(GroupShuffleSplit(1, test_size=uji, random_state=ACAK).split(X, y, grup))
        return latih, tes, GroupKFold(k)
    if jenis == "waktu":
        if waktu is None:
            raise DataTidakSah("Split waktu butuh kolom tanggal.")
        w = pd.to_datetime(waktu, errors="coerce")
        if w.isna().any():
            raise DataTidakSah("Kolom tanggal berisi nilai yang tidak bisa dibaca.")
        urut = np.argsort(w.to_numpy(), kind="stable")
        batas = int(len(urut) * (1 - uji))
        return urut[:batas], urut[batas:], TimeSeriesSplit(k)
    if tugas == "klasifikasi":
        terkecil = int(y.value_counts().min())
        if terkecil < 2 * k:
            raise DataTidakSah(f"Kelas terkecil hanya {terkecil} baris. Butuh minimal {2 * k} untuk {k} lipatan.")
        latih, tes = train_test_split(n, test_size=uji, stratify=y, random_state=ACAK)
        return latih, tes, StratifiedKFold(k, shuffle=True, random_state=ACAK)
    latih, tes = train_test_split(n, test_size=uji, random_state=ACAK)
    return latih, tes, KFold(k, shuffle=True, random_state=ACAK)


def latih(df: pd.DataFrame, target: str, tugas: str, algoritma: list[str], cfg: dict | None = None, lapor=lambda *_: None):
    """Validasi silang memilih pemenang, lalu data uji dinilai satu kali. Mengembalikan (hasil, pipeline)."""
    cfg = cfg or {}
    daftar = {"klasifikasi": KLASIFIKASI, "regresi": REGRESI}[tugas]
    if target not in df:
        raise DataTidakSah("Kolom target tidak ditemukan.")
    tak_dikenal = set(algoritma) - set(daftar)
    if tak_dikenal:
        raise DataTidakSah(f"Algoritma tidak dikenal: {', '.join(sorted(tak_dikenal))}")
    d = df[df[target].notna()].reset_index(drop=True)
    y = d[target].astype(str) if tugas == "klasifikasi" else pd.to_numeric(d[target], errors="coerce")
    if tugas == "regresi" and y.isna().any():
        raise DataTidakSah("Target regresi harus berupa angka.")
    if tugas == "klasifikasi" and y.nunique() < 2:
        raise DataTidakSah("Target klasifikasi butuh minimal dua kelas.")
    kg, kw = cfg.get("kolom_grup"), cfg.get("kolom_waktu")
    buang = [target, *cfg.get("buang", []), *(c for c in (kg, kw) if c)]
    X = _siapkan(d.drop(columns=list(dict.fromkeys(buang))))
    if X.shape[1] == 0:
        raise DataTidakSah("Tidak ada fitur yang tersisa.")
    il, iu, cv = _bagi(X, y, tugas, cfg, d[kg] if kg else None, d[kw] if kw else None)
    Xl, yl, Xu, yu = X.iloc[il], y.iloc[il], X.iloc[iu], y.iloc[iu]
    grup = d[kg].iloc[il] if kg and cfg.get("split") == "grup" else None
    metrik = "f1_macro" if tugas == "klasifikasi" else "neg_mean_absolute_error"
    papan, semua = [], ["dasar", *[a for a in dict.fromkeys(algoritma) if a != "dasar"]]
    for i, a in enumerate(semua):
        lapor(i, len(semua), a)
        n = cross_validate(Pipeline([("pra", _praproses(Xl)), ("model", daftar[a]())]), Xl, yl, cv=cv, groups=grup, scoring=metrik, error_score="raise")["test_score"]
        n = n if tugas == "klasifikasi" else -n
        papan.append({"algoritma": a, "rata_rata": float(n.mean()), "simpangan": float(n.std())})
    papan.sort(key=lambda r: r["rata_rata"], reverse=tugas == "klasifikasi")
    menang = papan[0]["algoritma"]
    pipa = Pipeline([("pra", _praproses(Xl)), ("model", daftar[menang]())]).fit(Xl, yl)
    p = pipa.predict(Xu)
    dasar = Pipeline([("pra", _praproses(Xl)), ("model", daftar["dasar"]())]).fit(Xl, yl).predict(Xu)
    ambil = Xu.sample(min(len(Xu), 1000), random_state=ACAK)
    imp = permutation_importance(pipa, ambil, yu.loc[ambil.index], n_repeats=3, random_state=ACAK, scoring=metrik)
    hasil = {"tugas": tugas, "target": target, "metrik": "f1_makro" if tugas == "klasifikasi" else "mae",
             "papan": papan, "pemenang": menang, "uji": _skor(tugas, yu, p), "uji_dasar": _skor(tugas, yu, dasar),
             "baris": {"latih": len(il), "uji": len(iu), "target_kosong": int(df[target].isna().sum())},
             "fitur": list(X.columns), "konfigurasi": {**cfg, "acak": ACAK},
             "penting": sorted(({"fitur": c, "nilai": float(v)} for c, v in zip(X.columns, imp.importances_mean)), key=lambda r: -r["nilai"])}
    if tugas == "klasifikasi":
        kelas = sorted(y.unique())
        hasil |= {"kelas": kelas, "matriks": confusion_matrix(yu, p, labels=kelas).tolist()}
    return hasil, pipa


def prediksi(pipa: Pipeline, fitur: list[str], df: pd.DataFrame) -> pd.DataFrame:
    hilang = [c for c in fitur if c not in df]
    if hilang:
        raise DataTidakSah("Kolom belum ada: " + ", ".join(hilang))
    return df.assign(prediksi=pipa.predict(_siapkan(df[fitur])))


def periksa_label(df: pd.DataFrame, target: str, buang: list[str] | None = None) -> list[dict]:
    """Confident Learning sederhana: baris yang yakin milik kelas lain. Perlu ditinjau manusia."""
    posisi = np.flatnonzero(df[target].notna().to_numpy())
    nomor = nomor_baris(df)
    d = df.iloc[posisi]
    y = d[target].astype(str)
    if y.nunique() < 2 or y.value_counts().min() < 5:
        raise DataTidakSah("Butuh minimal dua kelas dengan masing-masing 5 baris.")
    X = _siapkan(d.drop(columns=[target, *(buang or [])]))
    pipa = Pipeline([("pra", _praproses(X)), ("model", RandomForestClassifier(150, min_samples_leaf=3, random_state=ACAK))])
    P = cross_val_predict(pipa, X, y, cv=StratifiedKFold(5, shuffle=True, random_state=ACAK), method="predict_proba")
    kelas = np.array(sorted(y.unique()))
    yi = np.searchsorted(kelas, y.to_numpy())
    ambang = np.array([P[yi == k, k].mean() for k in range(len(kelas))])
    layak = np.where(P >= ambang, P, -1.0)
    tebak = layak.argmax(1)
    curiga = np.where((layak.max(1) > 0) & (tebak != yi))[0]
    selisih = P[curiga, tebak[curiga]] - P[curiga, yi[curiga]]
    urut = curiga[np.argsort(-selisih)]
    return [{"baris": nomor[posisi[i]], "label": str(kelas[yi[i]]), "saran": str(kelas[tebak[i]]), "keyakinan": round(float(P[i, tebak[i]]), 3)} for i in urut]


def klaster(df: pd.DataFrame, fitur: list[str], algoritma: str = "kmeans", k: int = 3, eps: float = 0.5, min_sampel: int = 5) -> dict:
    X = _praproses(df[fitur]).fit_transform(_siapkan(df[fitur]))
    if algoritma in ("kmeans", "gmm", "hierarki") and not 2 <= k < len(df):
        raise DataTidakSah("Jumlah klaster minimal 2 dan harus lebih kecil dari jumlah baris.")
    if algoritma == "hierarki" and len(df) > 5000:
        raise DataTidakSah("Hierarki dibatasi 5.000 baris karena boros memori.")
    m = {"kmeans": lambda: KMeans(k, n_init=10, random_state=ACAK), "gmm": lambda: GaussianMixture(k, random_state=ACAK),
         "hierarki": lambda: AgglomerativeClustering(k), "dbscan": lambda: DBSCAN(eps=eps, min_samples=min_sampel)}[algoritma]()
    label = m.fit_predict(X)
    inti = label != -1
    n = len(set(label[inti]))
    sil = float(silhouette_score(X[inti], label[inti], sample_size=min(int(inti.sum()), 2000), random_state=ACAK)) if 2 <= n < inti.sum() else None
    return {"label": label.tolist(), "jumlah": n, "derau": int((~inti).sum()), "silhouette": sil}
