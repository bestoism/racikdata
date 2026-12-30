from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

AKAR = Path(__file__).resolve().parents[2]
if str(AKAR) not in sys.path:
    sys.path.insert(0, str(AKAR))

from backend.app.main import app, buat_aplikasi  # noqa: E402


def test_sehat_mengembalikan_status_sehat() -> None:
    klien = TestClient(app)
    respon = klien.get("/sehat")
    assert respon.status_code == 200
    assert respon.json() == {
        "status": "sehat",
        "layanan": "racikdata-backend",
        "database": "belum_terhubung",
    }


def test_hanya_endpoint_sehat_yang_aktif() -> None:
    jalur = set(app.openapi()["paths"].keys())
    assert jalur == {"/sehat"}


def test_rute_tidak_ada_mengembalikan_format_galat() -> None:
    klien = TestClient(app)
    respon = klien.get("/rute-tidak-tersedia")
    assert respon.status_code == 404
    isi = respon.json()
    assert isi["kode"] == "tidak_ditemukan"
    assert isinstance(isi["pesan"], str) and len(isi["pesan"]) > 0


def test_cors_hanya_mengizinkan_asal_frontend(monkeypatch) -> None:
    monkeypatch.setenv("ASAL_FRONTEND", "http://localhost:3000")
    klien = TestClient(buat_aplikasi())

    respon_sah = klien.get("/sehat", headers={"Origin": "http://localhost:3000"})
    assert respon_sah.status_code == 200
    assert respon_sah.headers.get("access-control-allow-origin") == "http://localhost:3000"

    respon_asing = klien.get("/sehat", headers={"Origin": "https://asing.contoh"})
    assert respon_asing.status_code == 200
    assert respon_asing.headers.get("access-control-allow-origin") is None


def test_backend_tidak_mengimpor_scikit_learn() -> None:
    skrip = (
        "import sys; "
        "import backend.app.main; "
        "assert 'sklearn' not in sys.modules, 'sklearn terimpor di backend'; "
        "assert 'scikit_learn' not in sys.modules, 'scikit_learn terimpor di backend'"
    )
    hasil = subprocess.run(
        [sys.executable, "-c", skrip],
        cwd=str(AKAR),
        capture_output=True,
        text=True,
        check=False,
    )
    assert hasil.returncode == 0, hasil.stderr or hasil.stdout
