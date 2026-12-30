from __future__ import annotations

import os
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


def ambil_asal_frontend() -> list[str]:
    nilai = os.environ.get("ASAL_FRONTEND", "http://localhost:3000")
    daftar = [item.strip().rstrip("/") for item in nilai.split(",") if item.strip()]
    return daftar or ["http://localhost:3000"]


def buat_aplikasi() -> FastAPI:
    aplikasi = FastAPI(
        title="RacikData API",
        version="0.1.0",
    )

    aplikasi.add_middleware(
        CORSMiddleware,
        allow_origins=ambil_asal_frontend(),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    @aplikasi.exception_handler(StarletteHTTPException)
    async def tangani_http_galat(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        if exc.status_code == 404:
            kode = "tidak_ditemukan"
            pesan = "Alamat yang diminta tidak ditemukan."
        else:
            kode = f"http_{exc.status_code}"
            pesan = str(exc.detail) if exc.detail else "Permintaan tidak dapat diproses."
        return JSONResponse(
            status_code=exc.status_code,
            content={"kode": kode, "pesan": pesan},
        )

    @aplikasi.exception_handler(RequestValidationError)
    async def tangani_validasi_galat(
        _request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "kode": "permintaan_tidak_sah",
                "pesan": "Format permintaan tidak sesuai.",
            },
        )

    @aplikasi.exception_handler(Exception)
    async def tangani_galat_umum(_request: Request, _exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content={
                "kode": "galat_server",
                "pesan": "Terjadi gangguan pada layanan. Coba lagi nanti.",
            },
        )

    @aplikasi.get("/sehat")
    async def sehat() -> dict[str, Any]:
        return {
            "status": "sehat",
            "layanan": "racikdata-backend",
            "database": "belum_terhubung",
        }

    return aplikasi


app = buat_aplikasi()
