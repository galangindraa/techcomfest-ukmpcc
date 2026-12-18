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

MITRA terdiri dari **4 lapisan**: aplikasi klien (web, Android, iOS, WhatsApp), **backend API** sebagai pusat logika bisnis, **lapisan Multi-Agent AI**, serta **penyimpanan data dan layanan pihak ketiga**.

### 1. Gambaran Umum Sistem

```mermaid
flowchart TB
    subgraph CLIENT["Lapisan Klien"]
        direction LR
        POS["Dashboard Pemilik & Kasir<br/>Next.js /pos"]
        STORE["Toko Online & QR Meja<br/>Next.js /store"]
        KDS["Layar Dapur<br/>Next.js /kds"]
        AND["Aplikasi Android<br/>Kotlin + Compose"]
        IOS["Aplikasi iOS<br/>SwiftUI"]
        WAU["Pemilik via WhatsApp"]
    end

    subgraph VERCEL["Frontend - Vercel"]
        PROXY["Next.js Rewrites<br/>/api/v1/* dan /storage/*"]
    end

    subgraph BACKEND["Backend - FastAPI Python 3.12"]
        direction TB
        ROUTER["API Router v1<br/>auth, pos, inventory, finance, ai,<br/>fraud, store, payments, delivery, dll."]
        GUARD["Keamanan<br/>JWT, Role, Tenant, Paket Langganan"]
        SVC["Service Layer<br/>logika bisnis"]
        REPO["Repository Layer<br/>akses data per tenant"]
        AGENT["Multi-Agent AI<br/>LangGraph"]
    end

    subgraph DATA["Penyimpanan"]
        DB[("MySQL 8<br/>SQLAlchemy async")]
        RD[("Redis<br/>cache")]
        FILE["Fivemanage<br/>foto menu, logo, nota"]
    end

    subgraph EXT["Layanan Pihak Ketiga"]
        GEM["Google Gemini<br/>LLM + Vision OCR"]
        MID["Midtrans<br/>pembayaran"]
        BIT["Biteship<br/>GoSend / GrabExpress"]
        WAHA["WAHA / WhatsApp Cloud API"]
        GOO["Google OAuth"]
        SMTP["SMTP Email"]
    end

    POS --> PROXY
    STORE --> PROXY
    KDS --> PROXY
    PROXY --> ROUTER
    AND --> ROUTER
    IOS --> ROUTER
    WAU --> WAHA --> ROUTER

    ROUTER --> GUARD --> SVC --> REPO --> DB
    ROUTER --> AGENT
    AGENT --> SVC
    AGENT --> GEM
    SVC --> RD
    SVC --> FILE
    SVC --> MID
    SVC --> BIT
    SVC --> WAHA
    SVC --> GOO
    SVC --> SMTP
```

| Lapisan | Komponen | Peran |
|---|---|---|
| **Klien** | Next.js (dashboard `/pos`, toko `/store`, dapur `/kds`), Android, iOS, WhatsApp | Antarmuka untuk pemilik, kasir, dapur, dan pelanggan |
| **Gateway** | Next.js Rewrites di Vercel | Meneruskan `/api/v1/*` dan `/storage/*` ke backend, sehingga browser cukup memanggil domain frontend (tanpa masalah CORS) |
| **API** | FastAPI Router v1 | Endpoint REST per modul bisnis (auth, pos, inventory, finance, ai, fraud, store, payments, delivery, vouchers, branches, attendance, whatsapp, dll.) |
| **Keamanan** | `dependencies.py` | Validasi token JWT, hak akses per role (Owner/Manager/Staff), isolasi data per tenant, dan pengecekan fitur sesuai paket langganan |
| **Service** | `app/services/` | Logika bisnis: potong stok sesuai resep, pembukuan, deteksi fraud, pembayaran, pengiriman |
| **Repository** | `app/repositories/` | Query database yang selalu difilter berdasarkan `tenant_id` |
| **AI** | `app/agents/` (LangGraph + Gemini) | Memahami bahasa natural lalu mengeksekusi tindakan lewat service yang sama |
| **Data** | MySQL, Redis, Fivemanage | Data transaksional, cache, dan file gambar |

### 2. Alur Multi-Agent AI

Setiap pesan dari menu **Asisten AI** atau **WhatsApp** diproses oleh graf LangGraph berikut:

```mermaid
flowchart LR
    MSG["Pesan pengguna<br/>teks / foto nota"] --> ORC["Orchestrator<br/>Gemini mengklasifikasi intent<br/>dan mengekstrak data"]
    ORC -->|"finance_expense / income"| FIN["Finance Agent"]
    ORC -->|"inventory_*"| INV["Inventory Agent"]
    ORC -->|"reporting_summary"| REP["Reporting Agent"]
    ORC -->|"fraud_audit"| FRA["Fraud Agent"]
    ORC -->|"procurement / approval"| SUP["Supplier Agent"]
    ORC -->|"general_chat"| GEN["General Agent<br/>sapaan & tips bisnis"]
    FIN --> APR{"Perlu<br/>persetujuan?"}
    SUP --> APR
    APR -->|"Ya"| CONF["Minta konfirmasi pemilik"]
    APR -->|"Tidak"| RES["Jawaban ke pengguna"]
    INV --> RES
    REP --> RES
    FRA --> RES
    GEN --> RES
    CONF --> RES
```

1. **Orchestrator** mengirim pesan ke Gemini untuk menentukan *intent* (misalnya `finance_expense`) dan mengekstrak entitas seperti nama barang, jumlah, nominal, dan kategori. Kalau ada foto nota, **Gemini Vision** membaca isinya (OCR).
2. **Router** meneruskan ke agen spesialis sesuai intent.
3. **Agen spesialis** memanggil *tools* yang terhubung ke service layer, jadi aturan bisnis dan isolasi tenant tetap berlaku sama seperti saat lewat dashboard.
4. Tindakan yang mengubah data penting (catat transaksi, buat purchase order) ditandai **`requires_approval`** dan baru disimpan setelah pemilik mengonfirmasi.
5. Setiap agen menghasilkan jawaban dalam format Markdown yang mudah dibaca.

### 3. Alur Pesanan Pelanggan (QR Meja hingga Dapur)

```mermaid
sequenceDiagram
    actor P as Pelanggan
    participant S as Toko Online / App
    participant B as Backend
    participant M as Midtrans
    participant K as Kasir & KDS
    P->>S: Scan QR meja, pilih menu
    S->>B: Buat pesanan
    B->>M: Minta transaksi pembayaran
    M-->>P: Halaman bayar (QRIS, e-wallet, VA)
    M-->>B: Notifikasi pembayaran berhasil
    B->>B: Simpan pesanan, potong stok sesuai resep
    K->>B: Cek pesanan baru berkala (polling 5-8 detik)
    B-->>K: Pesanan muncul di Pesanan Online & layar dapur
```

### 4. Prinsip Desain

- **Multi-tenant**: satu sistem melayani banyak usaha, dan setiap tabel bisnis punya `tenant_id` yang selalu difilter di repository.
- **Multi-cabang**: data stok, transaksi, dan karyawan bisa dipisah per cabang.
- **Berlapis (layered)**: Router → Service → Repository, sehingga dashboard, aplikasi mobile, WhatsApp, dan agen AI memakai logika bisnis yang sama.
- **Fitur berdasarkan paket**: akses fitur (Toko Online, KDS, Supplier, dll.) dikunci di backend sesuai paket langganan (Starter / Pro / Growth).
- **Async penuh**: FastAPI + SQLAlchemy async supaya banyak request dan panggilan AI bisa berjalan bersamaan.
- **Keamanan**: password di-hash, autentikasi JWT dengan refresh token, login Google OAuth, kredensial Midtrans milik merchant dienkripsi, dan log otomatis menyamarkan data sensitif.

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
