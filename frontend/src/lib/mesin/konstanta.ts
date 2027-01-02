export const VERSI_PYODIDE = "314.0.8";

export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${VERSI_PYODIDE}/full/`;

export const PYODIDE_MODULE_URL = `${PYODIDE_INDEX_URL}pyodide.mjs`;

export const BUNDEL_MESIN_URL = "/racik-mesin.json";

export const BATAS_UKURAN_FILE_BYTE = 10 * 1024 * 1024;

export const ALGORITMA_KLASIFIKASI = [
  "logistic_regression",
  "knn",
  "naive_bayes",
  "svm",
  "decision_tree",
  "random_forest",
] as const;

export const ALGORITMA_REGRESI = [
  "linear",
  "ridge",
  "lasso",
  "knn",
  "svr",
  "decision_tree",
  "random_forest",
] as const;
