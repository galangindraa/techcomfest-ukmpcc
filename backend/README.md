# MITRA — Multi-Agent Business Operator Backend

MITRA (**Multi-Agent Business Operator**) adalah sistem operasi bisnis cerdas bertenaga AI (*AI-powered business operating system*) yang dirancang khusus untuk membantu UMKM (warung kopi, coffee shop, cafe, restoran kecil, warung makan, dan retail mikro) dalam mengelola operasional harian melalui arsitektur Multi-Agent berbasis Google Gemini dan LangGraph.

---

## 🚀 Teknologi Utama

- **Programming Language**: Python 3.12+ (Async I/O)
- **Web Framework**: FastAPI, Uvicorn, Pydantic v2, Pydantic Settings
- **AI & Multi-Agent**: Google Gemini API via Google Gen AI SDK (`google-genai`), LangGraph, LangChain Core
- **Database**: MySQL 8.0+ (InnoDB, UTF-8 MB4), SQLAlchemy 2.x (AsyncSession), `asyncmy`
- **Database Migrations**: Alembic (Async runner)
- **Caching & Queue**: Redis (Local standalone)
- **Document & OCR**: Gemini Vision, Pillow, OpenPyXL, Pandas
- **Testing**: Pytest, Pytest-asyncio, HTTPX

> **Catatan Penting**: Sistem ini dirancang untuk dijalankan langsung di mesin lokal/server **tanpa Docker** (*Docker-free architecture*).

---

## 📁 Struktur Direktori

```text
backend/
├── app/
│   ├── main.py                  # Entry point FastAPI & Lifespan
│   ├── config.py                # Pydantic Settings & Environment loader
│   ├── api/
│   │   ├── dependencies.py      # Dependency injection (DB session, Tenant, Auth)
│   │   └── v1/
│   │       ├── router.py        # API v1 Aggregator Router
│   │       └── health.py        # Health check endpoints (/health, /database, /redis)
│   ├── agents/                  # LangGraph multi-agent orchestration
│   ├── core/
│   │   ├── exceptions.py        # Custom domain exceptions
│   │   ├── logging.py           # Structured logging with sensitive data redaction
│   │   └── redis_client.py      # Async Redis client & health checker
│   ├── database/
│   │   ├── base.py              # DeclarativeBase, TimestampMixin, TenantMixin
│   │   ├── connection.py        # Async SQLAlchemy engine & sessionmaker
│   │   └── session.py           # get_db AsyncSession generator
│   ├── models/                  # SQLAlchemy 2.0 ORM models
│   ├── schemas/                 # Pydantic validation schemas
│   ├── repositories/            # Tenant-scoped data access repositories
│   ├── services/                # Validated business services
│   ├── integrations/            # Google Gemini & WhatsApp integrations
│   ├── tasks/                   # Background monitors & scheduled jobs
│   └── utils/                   # DateTime, Currency, File helpers
├── alembic/                     # Database migration scripts
├── scripts/
│   └── create_database.py       # Helper script to auto-create MySQL database
├── storage/
│   ├── receipts/                # Local storage for bill & receipt images
│   └── reports/                 # Local storage for exported Excel reports
├── tests/
│   ├── conftest.py              # Pytest async client & session fixtures
│   └── test_foundation.py       # Phase 1 unit & integration tests
├── .env.example                 # Example environment variables
├── alembic.ini                  # Alembic configuration
├── pytest.ini                   # Pytest configuration
├── requirements.txt             # Pinned Python dependencies
└── README.md                    # Installation and usage guide
```

---

## 🛠️ Panduan Instalasi Lokal (Tanpa Docker)

### 1. Prasyarat Sistem
Pastikan perangkat Anda telah terinstal:
- **Python 3.12** atau lebih baru (`python --version`)
- **MySQL Server 8.0+** (bisa menggunakan instalasi MySQL standalone atau tool lokal seperti Laragon / XAMPP)
- **Redis Server** (bisa menggunakan Redis for Windows atau native redis-server)
- **Git**

---

### 2. Setup Virtual Environment

Buka terminal/PowerShell pada direktori proyek `backend`:

#### Windows (PowerShell):
```powershell
python -m venv .venv
.\.venv\Scripts\activate
```

#### Linux / macOS:
```bash
python3 -m venv .venv
source .venv/bin/activate
```

---

### 3. Install Dependensi Python

```bash
pip install -r requirements.txt
```

---

### 4. Konfigurasi Environment Variables

Salin file `.env.example` menjadi `.env`:

#### Windows:
```powershell
Copy-Item .env.example .env
```

#### Linux / macOS:
```bash
cp .env.example .env
```

Buka file `.env` dan sesuaikan parameter berikut:
```env
APP_NAME=MITRA
APP_ENV=development
DEBUG=true
SECRET_KEY=ganti_dengan_random_secret_minimal_32_karakter

# Google Gemini API
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash

# MySQL Database
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=mitra_db

DATABASE_URL=mysql+asyncmy://root:@localhost:3306/mitra_db

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_URL=redis://localhost:6379/0
```

---

### 5. Inisialisasi Database MySQL

Pastikan MySQL Server Anda sedang berjalan di port `3306`.

Jalankan script otomatis untuk membuat database `mitra_db`:
```bash
python -m scripts.create_database
```

Jalankan migration Alembic ke versi terbaru:
```bash
alembic upgrade head
```

---

### 6. Menjalankan Backend Server

Jalankan server pengembangan menggunakan Uvicorn:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Setelah server aktif, Anda dapat membuka:
- **Root API**: [http://localhost:8000/](http://localhost:8000/)
- **Interactive Swagger UI**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **Alternative ReDoc UI**: [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

### 7. Memeriksa Status Kesehatan Sistem (Health Check)

Endpoint health check tersedia di:
- **General Health**: `GET http://localhost:8000/api/v1/health`
- **Database MySQL Health**: `GET http://localhost:8000/api/v1/health/database`
- **Redis Cache Health**: `GET http://localhost:8000/api/v1/health/redis`

Contoh response `GET /api/v1/health/database`:
```json
{
  "status": "healthy",
  "component": "database",
  "engine": "MySQL (asyncmy)",
  "host": "localhost",
  "port": 3306,
  "database": "mitra_db",
  "connected": true,
  "timestamp": "2026-11-17T11:28:42.803000Z"
}
```

---

### 8. Endpoint API Autentikasi & Multi-Tenant

Sistem menyediakan endpoint lengkap untuk registrasi, login JWT, dan manajemen tenant:

#### Autentikasi:
- `POST /api/v1/auth/register` — Mendaftarkan user baru dan opsional langsung membuat profil bisnis (tenant).
- `POST /api/v1/auth/login` — Login dengan email & password, mengembalikan `access_token`, `refresh_token`, dan daftar tenant.
- `POST /api/v1/auth/refresh` — Memperbarui `access_token` menggunakan `refresh_token`.
- `POST /api/v1/auth/logout` — Logout user session.
- `GET /api/v1/auth/me` — Melihat profil user aktif beserta seluruh tenant dan rolenya.

#### Tenant & Team Management (RBAC):
- `POST /api/v1/tenants` — Membuat tenant baru (user otomatis menjadi `OWNER`).
- `GET /api/v1/tenants` — Menampilkan seluruh tenant yang dapat diakses oleh user.
- `POST /api/v1/tenants/{tenant_id}/members` — Menambahkan anggota tim (memerlukan role minimal `ADMIN` atau `OWNER`).
- `GET /api/v1/tenants/{tenant_id}/members` — Menampilkan seluruh anggota tim pada tenant terkait.

---

### 9. Endpoint Core Business Modules & AI Operator

Sistem MITRA menyediakan API bisnis dan AI komprehensif:

#### A. Inventory & Resep (BOM)
- `GET /api/v1/inventory` — Katalog produk (bahan baku & menu jadi).
- `POST /api/v1/inventory` — Tambah produk baru dengan batas stok minimum.
- `GET /api/v1/inventory/alerts` — Notifikasi produk di bawah batas minimum (*low/critical stock*).
- `GET /api/v1/inventory/predictions` — Prediksi kehabisan bahan baku (kecepatan konsumsi) dan rekomendasi restock.
- `POST /api/v1/inventory/{id}/add` — Tambah stok manual (*stock-in*).
- `POST /api/v1/inventory/{id}/reduce` — Kurangi stok manual (*stock-out*).
- `POST /api/v1/inventory/{id}/adjust` — Stock opname / penyesuaian stok.
- `POST /api/v1/inventory/{id}/recipe` — Komposisi bahan baku (*Bill of Materials* / BOM).

#### B. Keuangan & Transaksi
- `GET /api/v1/finance/transactions` — Riwayat transaksi (pemasukan & pengeluaran).
- `POST /api/v1/finance/transactions` — Catat transaksi baru (otomatis memotong stok bahan jika produk memiliki resep).
- `GET /api/v1/finance/summary` — Ringkasan keuangan (total pemasukan, pengeluaran, margin).

#### C. Laporan & Ekspor Excel (OpenPyXL)
- `GET /api/v1/reports/summary` — Laporan keuangan dan operasional teragregasi (harian, mingguan, bulanan, produk terlaris).
- `GET /api/v1/reports/export` — Ekspor laporan operasional ke format file Microsoft Excel (`.xlsx`).

#### D. Pengadaan & Supplier
- `GET /api/v1/suppliers` & `POST /api/v1/suppliers` — Manajemen supplier dan katalog harga bahan.
- `POST /api/v1/purchase-orders` — Buat Purchase Order (PO).
- `POST /api/v1/purchase-orders/{id}/send` — Kirim PO ke supplier via WhatsApp.
- `POST /api/v1/purchase-orders/{id}/receive` — Terima barang dari supplier (otomatis menambah stok barang).

#### E. AI Chat & OCR Gemini Vision
- `POST /api/v1/ai/chat` — Interaksi natural language dengan LangGraph Multi-Agent:
  - *"Beli biji kopi 2 kg seharga 170 ribu"* ➡️ Finance Agent
  - *"Berapa stok biji kopi sekarang?"* ➡️ Inventory Agent
  - *"Coba prediksi bahan baku apa yang akan habis minggu depan"* ➡️ Inventory Agent (Prediction)
  - *"Berapa pemasukan minggu ini?"* ➡️ Reporting Agent
  - *"Tolong siapkan pemesanan stok ke supplier"* ➡️ Supplier Agent (Draft PO dengan Approval)
- `POST /api/v1/ai/chat/image` — Upload foto nota / struk untuk OCR otomatis via Gemini Vision.
- `POST /api/v1/ai/chat/image/{receipt_id}/confirm` — Konfirmasi pencatatan pengeluaran hasil OCR.

---

### 10. Integrasi WhatsApp Gratis (WAHA - WhatsApp HTTP API)

MITRA menggunakan **WAHA (WhatsApp HTTP API)** yang gratis dan open-source untuk integrasi WhatsApp dua arah tanpa biaya bulanan WhatsApp Business Cloud API.

#### Setup WAHA:
1. Jalankan binary WAHA di komputer lokal pada port `3000`.
2. Buka dashboard WAHA di `http://localhost:3000/dashboard` dan scan QR code menggunakan aplikasi WhatsApp di smartphone Anda.
3. Konfigurasikan webhook WAHA menuju server backend MITRA:
   - **URL**: `http://localhost:8000/api/v1/integrations/whatsapp/webhook`
   - **Events**: `message`
4. Sekarang pemilik bisnis dapat mengirim pesan WhatsApp atau foto struk nota langsung ke nomor tersebut dan MITRA akan membalas secara otomatis!

---

### 11. Menjalankan Automated Test Suite

Uji seluruh 20 test suite mencakup Fondasi, Auth, RBAC, Multi-Tenant, Core Business, LangGraph Agents, OCR, dan WhatsApp Webhook:

```bash
pytest -v
```

Hasil pengujian mencakup:
- Inisialisasi konfigurasi Pydantic Settings
- Redaksi data sensitif (password/token/API keys) pada logger
- Penanganan dan format JSON Custom Domain Exceptions
- Base model SQLAlchemy dan Mixins (Timestamp & Tenant)
- Health check endpoint (General, Database asyncmy, Redis)
- Hashing password bcrypt dan JWT token flow
- Alur register, login, refresh token, profile me, dan logout
- Isolasi multi-tenant data (Tenant A vs Tenant B) dan proteksi `TENANT_MISMATCH`
- Role-Based Access Control (RBAC: `OWNER`, `ADMIN`, `CASHIER`, `STAFF`)
- Resolusi konteks tenant via dependency `get_tenant_context` dan `require_role`
- Siklus hidup inventori, audit trail movement, guard anti-negatif stok, dan prediksi kehabisan bahan
- Pencatatan pengeluaran/pemasukan keuangan dan auto-deduction bahan baku berbasis resep (BOM)
- Agregasi laporan dan ekspor file Excel (`.xlsx`) via OpenPyXL
- Pengadaan barang ke supplier dan konfirmasi penerimaan PO (auto-increment stock)
- Eksekusi LangGraph Multi-Agent (Orchestrator, Finance, Inventory, Reporting, Supplier)
- OCR struk/nota dengan Gemini Vision dan konfirmasi approval
- Inbound webhook processing WhatsApp WAHA secara end-to-end

### API tambahan: toko pelanggan dan cabang

Sebelum menjalankan backend setelah update ini, terapkan migrasi:

```bash
alembic upgrade head
```

API pesanan online:
- `GET /api/v1/store/{tenant_id}` menampilkan katalog aktif dan status kesiapan pembayaran.
- `POST /api/v1/store/{tenant_id}/orders` membuat pesanan dan access token acak.
- `POST /api/v1/store/orders/{order_id}/payment` membuat Snap token setelah memvalidasi access token pesanan.
- `GET /api/v1/store/orders/{order_id}/status?access_token=...` memeriksa status Midtrans dari backend.
- `GET /api/v1/orders` dan `PATCH /api/v1/orders/{order_id}/status` mengelola pesanan tenant yang terautentikasi.

Pembayaran hanya menjadi pemasukan dan memicu pengurangan stok resep setelah backend menerima notifikasi bertanda tangan yang valid atau memverifikasi status Midtrans langsung. Toko harus memakai koneksi merchant Midtrans tenant yang aktif.

API cabang tenant: `GET/POST /api/v1/branches` dan `PATCH /api/v1/branches/{branch_id}`. Cabang saat ini menyimpan profil lokasi; pemisahan stok, POS, staf, dan laporan per cabang belum tersedia.

### Paket dan billing langganan

Edit `config/subscription_plans.json` untuk mengganti nama paket, fitur, durasi (key jumlah bulan), dan harga Rupiah. Harga hanya dibaca backend; frontend tidak dapat mengirim atau mengganti nominal transaksi. Paket default: Starter Rp99.000/bulan atau Rp990.000/12 bulan; Growth Rp249.000/bulan atau Rp2.490.000/12 bulan.

API: `GET /api/v1/subscriptions/plans`, `GET /status`, `POST /checkout`, `GET /payments`, dan `POST /payments/{payment_id}/refresh`. Checkout menggunakan kredensial Midtrans platform (`MIDTRANS_PLATFORM_*`), terpisah dari merchant Midtrans tiap bisnis. Paket baru aktif setelah status pembayaran terverifikasi backend.
