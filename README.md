# MITRA — Multi-Agent Business Operator untuk UMKM

**MITRA** adalah sistem operasi bisnis bertenaga AI untuk UMKM kuliner dan retail mikro: warung kopi, coffee shop, kafe, restoran kecil, warung makan, dan toko kelontong. Kasir, stok bahan, keuangan, supplier, pesanan online, sampai deteksi kecurangan bisa dikelola dari satu dashboard. Pemilik usaha juga dibantu oleh tim **agen AI (Google Gemini + LangGraph)** yang bisa diajak ngobrol dengan bahasa sehari-hari.

> Dibuat untuk lomba **TechComFest**.

---

## 🔑 Akses Demo (untuk Juri)

Fitur utama MITRA ada **di dalam dashboard setelah login**. Silakan gunakan akun demo berikut:

| | |
|---|---|
| **URL Website** | https://frontend-zeta-one-lkftmiwcdb.vercel.app/login |
| **Email** | `galanggeming3@gmail.com` |
| **Password** | `@Cheybol13` |

**Cara masuk:**
1. Buka https://frontend-zeta-one-lkftmiwcdb.vercel.app/login
2. Masukkan email dan password di atas, lalu klik **Masuk**.
3. Setelah login, Anda akan diarahkan ke dashboard kasir (`/pos`). Semua fitur bisa diakses dari menu di sidebar kiri.

> [!NOTE]
> Akun ini khusus untuk demo/penjurian. Mohon tidak mengganti password atau menghapus data agar juri lain tetap bisa mencoba.

---

## 🧭 Panduan Singkat Mencoba Fitur Utama

Urutan yang kami sarankan supaya Anda bisa melihat alur lengkap MITRA dalam ±10 menit:

| # | Menu di Sidebar | Yang Bisa Dicoba |
|---|---|---|
| 1 | **Kasir** | Pilih menu, masukkan ke keranjang, lalu proses pembayaran. Stok bahan akan terpotong otomatis sesuai resep. |
| 2 | **Asisten AI** | Ngobrol dengan AI, misalnya: *"Berapa omzet hari ini?"*, *"Stok apa yang mau habis?"*, *"Catat pengeluaran beli gula 50 ribu"*, *"Cek ada kecurangan nggak?"* |
| 3 | **AI Fraud Guard** | Lihat hasil audit kecurangan otomatis: kebocoran stok, anomali kasir/void, nota ganda/mark-up, dan anomali kas. |
| 4 | **Stok Bahan** | Pantau stok bahan baku, peringatan stok menipis, dan riwayat barang masuk/keluar. |
| 5 | **Pemasukan & Pengeluaran** | Catatan keuangan harian, termasuk **scan foto nota belanja (OCR)** yang langsung jadi transaksi. |
| 6 | **Riwayat Penjualan** | Rekap transaksi dan ekspor laporan ke Excel. |
| 7 | **Meja & QR** → **Pesanan Online** | Buat QR untuk meja. Pelanggan scan QR lalu pesan dari HP, dan pesanannya masuk ke menu *Pesanan Online*. |

---

## ✨ Fitur Lengkap

### 🤖 Multi-Agent AI (inti inovasi)
Satu **Orchestrator Agent** membaca maksud pesan pemilik usaha, lalu meneruskannya ke agen spesialis:

| Agen | Tugas |
|---|---|
| **Orchestrator** | Memahami maksud pesan (bahasa natural) dan memilih agen yang tepat |
| **Finance Agent** | Mencatat pemasukan/pengeluaran dan merangkum arus kas |
| **Inventory Agent** | Cek stok, stok masuk/keluar, peringatan stok menipis |
| **Reporting Agent** | Ringkasan penjualan dan performa bisnis |
| **Supplier Agent** | Rekomendasi pemesanan ulang dan purchase order ke supplier |
| **Fraud Agent** | Audit kecurangan hybrid (aturan + AI) dengan tingkat risiko Tinggi/Sedang/Rendah |

Tindakan penting (misalnya mencatat transaksi) melewati **konfirmasi persetujuan** dari pemilik dulu sebelum disimpan.

### 🧾 Operasional Toko (Dashboard `/pos`)
- **Kasir (POS)**: transaksi cepat, cetak struk 58 mm lewat printer Bluetooth, dan tetap jalan saat Wi-Fi mati.
- **Daftar Menu**: kelola produk beserta resep/BOM untuk potong stok otomatis.
- **Stok Bahan**: inventaris bahan baku dan peringatan stok menipis.
- **Supplier & Pesan Stok**: data supplier dan purchase order.
- **Pemasukan & Pengeluaran**: pembukuan harian dan scan nota dengan **Gemini Vision (OCR)**.
- **Riwayat Penjualan**: rekap transaksi dan ekspor Excel.
- **AI Fraud Guard**: deteksi kebocoran stok, void mencurigakan, nota ganda, dan anomali kas.
- **Promo & Voucher**: voucher diskon dan saran promo di jam sepi.
- **Absensi Staf** dan **Akun Karyawan**: kehadiran dan hak akses karyawan.
- **Cabang & Outlet**: kelola banyak cabang.
- **Tampilan Toko**: atur logo, banner, dan warna toko online.
- **Pembayaran, WA & Kurir**: integrasi Midtrans, WhatsApp, dan Biteship (GoSend/GrabExpress).

### 🛒 Toko Online & Pelanggan
- **Toko online per usaha** (`/store/[nama-usaha]`) dan **pemesanan lewat scan QR meja**.
- **Split bill**: tagihan bisa dibagi antar teman.
- **Pesan antar** dengan pilihan lokasi di peta (GoSend/GrabExpress via Biteship).
- **Pembayaran online** via Midtrans.
- **Kitchen Display System (KDS)** (`/kds`): layar pesanan untuk dapur/barista.

### 💬 Asisten WhatsApp
Pemilik bisa bertanya atau mencatat transaksi lewat WhatsApp, dan diproses oleh agen AI yang sama.

### 📱 Aplikasi Mobile Pelanggan
- **Android** (`Android/MitraStore`, Kotlin + Jetpack Compose): direktori toko, scan QR meja, storefront, pembayaran & split bill, login WhatsApp.
- **iOS** (`IOS/TestApp`, SwiftUI): storefront, scan QR, pilih lokasi antar di peta, split bill, voucher, login Google & WhatsApp.

---

## 🏗️ Arsitektur

```mermaid
flowchart LR
    W["Web Dashboard & Toko Online<br/>Next.js"] --> API
    A["Aplikasi Android<br/>Kotlin"] --> API
    I["Aplikasi iOS<br/>SwiftUI"] --> API
    WA["WhatsApp"] --> API
    API["Backend FastAPI"] --> AG["Multi-Agent LangGraph<br/>Google Gemini"]
    API --> DB[("MySQL")]
    API --> R[("Redis")]
    API --> EXT["Midtrans · Biteship"]
```

## 🛠️ Teknologi

| Bagian | Teknologi |
|---|---|
| **Frontend Web** | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zustand, React Hook Form + Zod, Leaflet, Socket.IO |
| **Backend** | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic |
| **AI** | Google Gemini (`google-genai`), LangGraph, LangChain Core, Gemini Vision (OCR) |
| **Database & Cache** | MySQL 8, Redis |
| **Integrasi** | Midtrans (pembayaran), Biteship (kurir), WhatsApp |
| **Mobile** | Android (Kotlin, Jetpack Compose), iOS (SwiftUI) |
| **Deployment** | Vercel |

---

## 📁 Struktur Repository

```text
techcomfest-ukmpcc/
├── frontend/          # Web dashboard (POS), toko online, KDS — Next.js
├── backend/           # REST API + Multi-Agent AI — FastAPI
│   ├── app/agents/    # Orchestrator & agen spesialis (LangGraph)
│   ├── app/api/v1/    # Endpoint API
│   └── docs/          # Kontrak API & dokumentasi Midtrans
├── Android/           # Aplikasi pelanggan Android
└── IOS/               # Aplikasi pelanggan iOS
```

---

## 💻 Menjalankan Secara Lokal

### Backend
Prasyarat: Python 3.12+, MySQL 8+, Redis.

```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\activate   |   Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # isi GEMINI_API_KEY, DATABASE_URL, REDIS_URL, dll.
python -m scripts.create_database
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
Dokumentasi API interaktif: http://localhost:8000/docs. Panduan lengkap ada di [backend/README.md](backend/README.md).

### Frontend
Prasyarat: Node.js 20+.

```bash
cd frontend
npm install
cp .env.example .env.local    # arahkan URL API ke backend
npm run dev
```
Buka http://127.0.0.1:3001

---

## 📄 Dokumentasi Tambahan
- [Kontrak API](backend/docs/API_CONTRACT.md)
- [Integrasi Midtrans](backend/docs/MIDTRANS.md)
