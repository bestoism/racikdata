import { BATAS_UKURAN_FILE_BYTE } from "./konstanta";
import {
  GalatMesin,
  type AksiWorker,
  type BalasanWorker,
  type HasilBaca,
  type HasilBandingkanKontrak,
  type HasilEkspor,
  type HasilLatih,
  type HasilMuat,
  type HasilMuatModel,
  type HasilPeriksaKontrak,
  type HasilPrediksi,
  type HasilProfil,
  type HasilTerapkanResep,
  type HasilValidasiPola,
  type KontrakData,
  type LangkahResep,
  type ModeTerapkanResep,
  type OpsiEkspor,
  type OpsiLatih,
  type OpsiPrediksi,
  type PermintaanWorker,
  type ProgresWorker,
  type SaranLatihan,
  type SaranResep,
  type TemuanKebocoran,
  type TugasModel,
} from "./tipe";

interface PekerjaanTertunda {
  id: string;
  aksi: AksiWorker;
  isi?: unknown;
  transfer?: Transferable[];
  onProgres?: (progres: ProgresWorker) => void;
  resolve: (nilai: unknown) => void;
  reject: (alasan: Error) => void;
}

const URL_WORKER_MESIN =
  process.env.NEXT_PUBLIC_URL_WORKER_MESIN ?? "/mesin-worker.mjs";

export class KlienMesin {
  private worker: Worker | null = null;
  private aktif: PekerjaanTertunda | null = null;
  private antrean: PekerjaanTertunda[] = [];
  private nomorUrut = 0;
  private sudahMuat = false;
  private sudahBaca = false;

  private pastikanWorker(): Worker {
    if (!this.worker) {
      const workerBaru = new Worker(URL_WORKER_MESIN, {
        type: "module",
      });
      workerBaru.onmessage = (event: MessageEvent<BalasanWorker>) => {
        this.tanganiPesan(workerBaru, event.data);
      };
      workerBaru.onerror = () => {
        this.tanganiCrash(workerBaru);
      };
      this.worker = workerBaru;
    }
    return this.worker;
  }

  private tanganiPesan(sumber: Worker, pesan: BalasanWorker): void {
    if (sumber !== this.worker || !this.aktif || pesan.id !== this.aktif.id) {
      return;
    }

    if (pesan.jenis === "progres") {
      this.aktif.onProgres?.(pesan.isi);
      return;
    }

    const pekerjaan = this.aktif;
    this.aktif = null;

    if (pesan.jenis === "hasil") {
      if (pekerjaan.aksi === "muat") {
        this.sudahMuat = true;
      } else if (pekerjaan.aksi === "baca") {
        this.sudahBaca = true;
      }
      pekerjaan.resolve(pesan.isi);
    } else {
      pekerjaan.reject(new GalatMesin(pesan.isi.kode, pesan.isi.pesan));
    }

    this.jalankanBerikutnya();
  }

  private tanganiCrash(sumber: Worker): void {
    if (sumber !== this.worker) {
      return;
    }
    sumber.terminate();
    this.worker = null;
    this.sudahMuat = false;
    this.sudahBaca = false;

    const galat = new GalatMesin(
      "galat_mesin",
      "Worker berhenti mendadak. Muat ulang data lalu coba lagi.",
    );
    const pekerjaanAktif = this.aktif;
    const sisaAntrean = this.antrean.splice(0);
    this.aktif = null;

    pekerjaanAktif?.reject(galat);
    for (const item of sisaAntrean) {
      item.reject(galat);
    }
  }

  private jalankanBerikutnya(): void {
    if (this.aktif || this.antrean.length === 0) {
      return;
    }

    const berikutnya = this.antrean.shift()!;
    this.aktif = berikutnya;

    const worker = this.pastikanWorker();
    const permintaan: PermintaanWorker = {
      id: berikutnya.id,
      aksi: berikutnya.aksi,
      isi: berikutnya.isi,
    };

    if (berikutnya.transfer && berikutnya.transfer.length > 0) {
      worker.postMessage(permintaan, berikutnya.transfer);
    } else {
      worker.postMessage(permintaan);
    }
  }

  private kirim<THasil>(
    aksi: AksiWorker,
    isi?: unknown,
    opsi?: {
      onProgres?: (progres: ProgresWorker) => void;
      transfer?: Transferable[];
    },
  ): Promise<THasil> {
    this.nomorUrut += 1;
    const id = `tugas-${this.nomorUrut}`;

    return new Promise<THasil>((resolve, reject) => {
      this.antrean.push({
        id,
        aksi,
        isi,
        transfer: opsi?.transfer,
        onProgres: opsi?.onProgres,
        resolve: (nilai) => resolve(nilai as THasil),
        reject,
      });
      this.jalankanBerikutnya();
    });
  }

  get siap(): boolean {
    return this.sudahMuat;
  }

  get punyaData(): boolean {
    return this.sudahBaca;
  }

  get sedangSibuk(): boolean {
    return this.aktif !== null || this.antrean.length > 0;
  }

  muat(onProgres?: (progres: ProgresWorker) => void): Promise<HasilMuat> {
    return this.kirim<HasilMuat>("muat", undefined, { onProgres });
  }

  async baca(
    sumber: File | ArrayBuffer,
    desimal: "." | "," = ".",
  ): Promise<HasilBaca> {
    const ukuran =
      sumber instanceof ArrayBuffer ? sumber.byteLength : sumber.size;
    if (ukuran > BATAS_UKURAN_FILE_BYTE) {
      throw new GalatMesin(
        "file_terlalu_besar",
        "Ukuran berkas melebihi batas 10 MB.",
      );
    }

    const bufferAsli =
      sumber instanceof ArrayBuffer ? sumber : await sumber.arrayBuffer();

    // Selalu salin agar buffer milik pemanggil tetap utuh untuk pembacaan ulang setelah batal().
    const bufferTransfer = bufferAsli.slice(0);
    return this.kirim<HasilBaca>(
      "baca",
      { buffer: bufferTransfer, desimal },
      { transfer: [bufferTransfer] },
    );
  }

  profil(): Promise<HasilProfil> {
    return this.kirim<HasilProfil>("profil");
  }

  usulkanKontrak(nama: string): Promise<KontrakData> {
    return this.kirim<KontrakData>("usulkanKontrak", { nama });
  }

  async periksaKontrak(
    kontrak: KontrakData,
    sumberBaru?: File | ArrayBuffer,
    desimal: "." | "," = ".",
    abaikanKolom: string[] = [],
  ): Promise<HasilPeriksaKontrak> {
    if (!sumberBaru) {
      return this.kirim<HasilPeriksaKontrak>("periksaKontrak", {
        kontrak,
        abaikanKolom,
      });
    }

    const ukuran =
      sumberBaru instanceof ArrayBuffer
        ? sumberBaru.byteLength
        : sumberBaru.size;

    if (ukuran > BATAS_UKURAN_FILE_BYTE) {
      throw new GalatMesin(
        "file_terlalu_besar",
        "Ukuran berkas melebihi batas 10 MB.",
      );
    }

    const bufferAsli =
      sumberBaru instanceof ArrayBuffer
        ? sumberBaru
        : await sumberBaru.arrayBuffer();

    const bufferTransfer = bufferAsli.slice(0);
    return this.kirim<HasilPeriksaKontrak>(
      "periksaKontrak",
      { kontrak, buffer: bufferTransfer, desimal, abaikanKolom },
      { transfer: [bufferTransfer] },
    );
  }

  bandingkanKontrak(
    lama: KontrakData,
    baru: KontrakData,
  ): Promise<HasilBandingkanKontrak> {
    return this.kirim<HasilBandingkanKontrak>("bandingkanKontrak", {
      lama,
      baru,
    });
  }

  validasiPola(pola: string): Promise<HasilValidasiPola> {
    return this.kirim<HasilValidasiPola>("validasiPola", { pola });
  }

  sarankanResep(
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<SaranResep[]> {
    return this.kirim<SaranResep[]>("sarankanResep", undefined, { onProgres });
  }

  terapkanResep(
    resep: LangkahResep[],
    mode: ModeTerapkanResep = "pratinjau",
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<HasilTerapkanResep> {
    return this.kirim<HasilTerapkanResep>(
      "terapkanResep",
      { resep, mode },
      { onProgres },
    );
  }

  sarankanLatihan(
    target: string,
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<SaranLatihan> {
    return this.kirim<SaranLatihan>(
      "sarankanLatihan",
      { target },
      { onProgres },
    );
  }

  cekKebocoran(
    target: string,
    tugas: TugasModel,
  ): Promise<TemuanKebocoran[]> {
    return this.kirim<TemuanKebocoran[]>("cekKebocoran", { target, tugas });
  }

  latih(
    opsi: OpsiLatih,
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<HasilLatih> {
    return this.kirim<HasilLatih>("latih", opsi, { onProgres });
  }

  muatModel(
    buffer: ArrayBuffer,
    eksperimenId: string,
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<HasilMuatModel> {
    const salinan = buffer.slice(0);
    return this.kirim<HasilMuatModel>(
      "muatModel",
      { buffer: salinan, eksperimenId },
      { onProgres, transfer: [salinan] },
    );
  }

  async prediksi(
    opsi: OpsiPrediksi,
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<HasilPrediksi> {
    if (!opsi.buffer) {
      return this.kirim<HasilPrediksi>("prediksi", opsi, { onProgres });
    }
    if (opsi.buffer.byteLength > BATAS_UKURAN_FILE_BYTE) {
      throw new GalatMesin(
        "file_terlalu_besar",
        "Ukuran berkas melebihi batas 10 MB.",
      );
    }
    const bufferTransfer = opsi.buffer.slice(0);
    return this.kirim<HasilPrediksi>(
      "prediksi",
      { ...opsi, buffer: bufferTransfer },
      { onProgres, transfer: [bufferTransfer] },
    );
  }

  ekspor(
    opsi: OpsiEkspor,
    onProgres?: (progres: ProgresWorker) => void,
  ): Promise<HasilEkspor> {
    if (opsi.jenis === "paket") {
      const modelTransfer = opsi.model_bytes.slice(0);
      const transfer: Transferable[] = [modelTransfer];
      let dataTransfer: { nama: string; bytes: ArrayBuffer } | undefined;
      if (opsi.data) {
        const bytesData = opsi.data.bytes.slice(0);
        dataTransfer = { nama: opsi.data.nama, bytes: bytesData };
        transfer.push(bytesData);
      }
      return this.kirim<HasilEkspor>(
        "ekspor",
        {
          ...opsi,
          model_bytes: modelTransfer,
          ...(dataTransfer ? { data: dataTransfer } : {}),
        },
        { onProgres, transfer },
      );
    }
    return this.kirim<HasilEkspor>("ekspor", opsi, { onProgres });
  }

  batal(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.sudahMuat = false;
    this.sudahBaca = false;

    const galatBatal = new GalatMesin(
      "dibatalkan",
      "Pekerjaan dibatalkan oleh pengguna.",
    );

    const pekerjaanAktif = this.aktif;
    const sisaAntrean = this.antrean.splice(0);
    this.aktif = null;

    pekerjaanAktif?.reject(galatBatal);
    for (const item of sisaAntrean) {
      item.reject(galatBatal);
    }

    // Siapkan worker baru segera agar pekerjaan berikutnya langsung bisa berjalan.
    this.pastikanWorker();
  }

  tutup(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.sudahMuat = false;
    this.sudahBaca = false;

    const galatTutup = new GalatMesin(
      "dibatalkan",
      "Klien mesin ditutup.",
    );

    const pekerjaanAktif = this.aktif;
    const sisaAntrean = this.antrean.splice(0);
    this.aktif = null;

    pekerjaanAktif?.reject(galatTutup);
    for (const item of sisaAntrean) {
      item.reject(galatTutup);
    }
  }
}
