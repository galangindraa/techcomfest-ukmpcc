"""
Seed script: Membuat akun demo "Kopi Nusantara" dengan data realistis
untuk keperluan testing frontend MITRA.

Jalankan: python -m scripts.seed_demo
"""
import asyncio
import uuid
import random
from datetime import datetime, timedelta
from decimal import Decimal

import httpx

BASE_URL = "http://127.0.0.1:8000"

# ── Kredensial demo ───────────────────────────────────────────────────────────
DEMO_EMAIL    = "demokopi@mitra.id"
DEMO_PASSWORD = "Demo1234!"
DEMO_NAME     = "Budi Pemilik Kopi"
DEMO_PHONE    = "081999888777"
DEMO_BUSINESS = "Kopi Nusantara"
DEMO_TYPE     = "coffee_shop"

# ── Produk bahan baku ─────────────────────────────────────────────────────────
RAW_MATERIALS = [
    {"name":"Biji Kopi Arabika","sku":"RM-ARABIKA","unit":"kg","purchase_price":"95000","selling_price":"0","initial_stock":"20","minimum_stock":"5"},
    {"name":"Biji Kopi Robusta","sku":"RM-ROBUSTA","unit":"kg","purchase_price":"65000","selling_price":"0","initial_stock":"15","minimum_stock":"4"},
    {"name":"Susu Full Cream","sku":"RM-SUSU","unit":"liter","purchase_price":"18000","selling_price":"0","initial_stock":"30","minimum_stock":"10"},
    {"name":"Gula Pasir","sku":"RM-GULA","unit":"kg","purchase_price":"14000","selling_price":"0","initial_stock":"25","minimum_stock":"8"},
    {"name":"Sirup Hazelnut","sku":"RM-HAZEL","unit":"liter","purchase_price":"85000","selling_price":"0","initial_stock":"5","minimum_stock":"2"},
    {"name":"Sirup Vanilla","sku":"RM-VANILA","unit":"liter","purchase_price":"80000","selling_price":"0","initial_stock":"4","minimum_stock":"2"},
    {"name":"Coklat Bubuk","sku":"RM-CHOCO","unit":"kg","purchase_price":"75000","selling_price":"0","initial_stock":"8","minimum_stock":"3"},
    {"name":"Matcha Powder","sku":"RM-MATCHA","unit":"kg","purchase_price":"180000","selling_price":"0","initial_stock":"3","minimum_stock":"1"},
    {"name":"Cup 16oz","sku":"RM-CUP16","unit":"pcs","purchase_price":"700","selling_price":"0","initial_stock":"500","minimum_stock":"100"},
    {"name":"Cup 8oz","sku":"RM-CUP8","unit":"pcs","purchase_price":"500","selling_price":"0","initial_stock":"500","minimum_stock":"100"},
    {"name":"Sedotan","sku":"RM-SEDOT","unit":"pcs","purchase_price":"150","selling_price":"0","initial_stock":"1000","minimum_stock":"200"},
    {"name":"Tissue","sku":"RM-TISSUE","unit":"pack","purchase_price":"8000","selling_price":"0","initial_stock":"30","minimum_stock":"10"},
]

# ── Menu jadi ─────────────────────────────────────────────────────────────────
MENU_ITEMS = [
    {"name":"Es Kopi Susu","sku":"MN-EKS","unit":"cup","purchase_price":"8000","selling_price":"22000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Americano","sku":"MN-AMER","unit":"cup","purchase_price":"6000","selling_price":"18000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Cappuccino","sku":"MN-CAPP","unit":"cup","purchase_price":"9000","selling_price":"25000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Latte","sku":"MN-LATTE","unit":"cup","purchase_price":"9000","selling_price":"25000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Matcha Latte","sku":"MN-MATCHA","unit":"cup","purchase_price":"11000","selling_price":"28000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Coklat Panas","sku":"MN-CHOCO","unit":"cup","purchase_price":"8000","selling_price":"20000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Hazelnut Latte","sku":"MN-HAZEL","unit":"cup","purchase_price":"11000","selling_price":"28000","initial_stock":"0","minimum_stock":"0"},
    {"name":"Cold Brew","sku":"MN-CBREW","unit":"cup","purchase_price":"7000","selling_price":"20000","initial_stock":"0","minimum_stock":"0"},
]

SUPPLIERS = [
    {"name":"Supplier Biji Kopi Utama","phone_number":"081111111111","email":"kopi@supplier.id"},
    {"name":"Distributor Susu Segar","phone_number":"082222222222","email":"susu@dist.id"},
    {"name":"Toko Perlengkapan Kopi","phone_number":"083333333333","email":"perlengkapan@toko.id"},
]

async def register_or_login(client: httpx.AsyncClient):
    # Coba register dulu
    res = await client.post(f"{BASE_URL}/api/v1/auth/register", json={
        "name": DEMO_NAME,
        "email": DEMO_EMAIL,
        "password": DEMO_PASSWORD,
        "phone_number": DEMO_PHONE,
        "business_name": DEMO_BUSINESS,
        "business_type": DEMO_TYPE,
    })
    if res.status_code == 201:
        data = res.json()
        print(f"✅ Akun baru dibuat: {DEMO_EMAIL}")
        return data["access_token"], data["tenants"][0]["id"]

    # Sudah ada → login
    res = await client.post(f"{BASE_URL}/api/v1/auth/login", json={
        "email": DEMO_EMAIL,
        "password": DEMO_PASSWORD,
    })
    if res.status_code == 200:
        data = res.json()
        print(f"ℹ️  Login ke akun yang sudah ada: {DEMO_EMAIL}")
        return data["access_token"], data["tenants"][0]["id"]

    raise RuntimeError(f"Gagal register/login: {res.status_code} {res.text}")


async def seed_products(client, headers):
    print("\n📦 Menambahkan produk bahan baku...")
    prod_ids = {}
    for rm in RAW_MATERIALS:
        payload = {**rm, "category": "raw_material", "product_type": "raw_material"}
        r = await client.post(f"{BASE_URL}/api/v1/inventory", headers=headers, json=payload)
        if r.status_code in (200, 201):
            pid = r.json()["id"]
            prod_ids[rm["name"]] = pid
            print(f"   ✅ {rm['name']} (stok awal: {rm['initial_stock']} {rm['unit']})")
        else:
            print(f"   ⚠️  {rm['name']} gagal: {r.status_code} {r.text[:80]}")

    print("\n☕ Menambahkan menu (produk jadi)...")
    for mn in MENU_ITEMS:
        payload = {**mn, "category": "beverage", "product_type": "finished_good"}
        r = await client.post(f"{BASE_URL}/api/v1/inventory", headers=headers, json=payload)
        if r.status_code in (200, 201):
            pid = r.json()["id"]
            prod_ids[mn["name"]] = pid
            print(f"   ✅ {mn['name']}")
        else:
            print(f"   ⚠️  {mn['name']} gagal: {r.status_code} {r.text[:80]}")

    return prod_ids


async def seed_suppliers(client, headers):
    print("\n🏭 Menambahkan supplier...")
    sup_ids = []
    for s in SUPPLIERS:
        r = await client.post(f"{BASE_URL}/api/v1/suppliers", headers=headers, json=s)
        if r.status_code in (200, 201):
            sup_ids.append(r.json()["id"])
            print(f"   ✅ {s['name']}")
        else:
            print(f"   ⚠️  {s['name']} gagal: {r.status_code} {r.text[:80]}")
    return sup_ids


async def seed_stock_movements(client, headers, prod_ids):
    """Simulasi penggunaan stok harian selama 14 hari terakhir."""
    print("\n📉 Mensimulasikan pergerakan stok (14 hari terakhir)...")

    usage_map = {
        "Biji Kopi Arabika": 0.6,
        "Biji Kopi Robusta": 0.4,
        "Susu Full Cream": 2.0,
        "Gula Pasir": 0.5,
        "Sirup Hazelnut": 0.1,
        "Sirup Vanilla": 0.1,
        "Coklat Bubuk": 0.2,
        "Matcha Powder": 0.15,
        "Cup 16oz": 50,
        "Cup 8oz": 30,
        "Sedotan": 80,
        "Tissue": 1,
    }

    for name, daily_usage in usage_map.items():
        pid = prod_ids.get(name)
        if not pid:
            continue
        for _ in range(14):
            qty = round(daily_usage * random.uniform(0.7, 1.3), 3)
            r = await client.post(
                f"{BASE_URL}/api/v1/inventory/{pid}/reduce",
                headers=headers,
                json={"quantity": str(qty), "notes": "Pemakaian operasional harian"},
            )
            if r.status_code not in (200, 201):
                break  # stok habis, stop
    print("   ✅ Simulasi pemakaian 14 hari selesai")


async def seed_transactions(client, headers, prod_ids):
    """Buat 60 transaksi penjualan & 15 pengeluaran selama 30 hari."""
    print("\n💰 Membuat transaksi penjualan & pengeluaran...")

    menu_sales = [
        ("Es Kopi Susu", 22000),
        ("Americano", 18000),
        ("Cappuccino", 25000),
        ("Latte", 25000),
        ("Matcha Latte", 28000),
        ("Coklat Panas", 20000),
        ("Hazelnut Latte", 28000),
        ("Cold Brew", 20000),
    ]

    income_count = 0
    for i in range(60):
        # Pilih 1-4 menu random per transaksi
        items = random.sample(menu_sales, random.randint(1, 4))
        total = sum(harga * random.randint(1, 3) for _, harga in items)
        txn_items = [
            {
                "item_name": nama,
                "quantity": str(random.randint(1, 3)),
                "unit": "cup",
                "unit_price": str(harga),
                "subtotal": str(harga * random.randint(1, 3)),
                "product_id": prod_ids.get(nama),
            }
            for nama, harga in items
        ]

        days_ago = random.randint(0, 30)
        txn_date = (datetime.now() - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%S")

        r = await client.post(f"{BASE_URL}/api/v1/finance/income", headers=headers, json={
            "transaction_type": "income",
            "category": "sales",
            "total_amount": str(total),
            "transaction_date": txn_date,
            "payment_method": random.choice(["cash", "qris", "transfer"]),
            "description": f"Penjualan menu #{i+1}",
            "items": txn_items,
        })
        if r.status_code in (200, 201):
            income_count += 1
        elif i == 0:
            print(f"   ⚠️ Income error sample: {r.status_code} {r.text}")

    # Pengeluaran bahan baku
    expenses = [
        ("Pembelian Biji Kopi Arabika 5 kg", 475000),
        ("Pembelian Susu Full Cream 20 liter", 360000),
        ("Pembelian Gula Pasir 10 kg", 140000),
        ("Pembelian Cup & Sedotan", 185000),
        ("Pembelian Matcha Powder 1 kg", 180000),
        ("Bayar Listrik", 450000),
        ("Bayar Sewa Tempat", 2500000),
        ("Pembelian Sirup Hazelnut & Vanilla", 165000),
        ("Pembelian Coklat Bubuk 3 kg", 225000),
        ("Gaji Karyawan", 3000000),
        ("Pembelian Biji Kopi Robusta 5 kg", 325000),
        ("Service Mesin Espresso", 350000),
        ("Pembelian Tissue & Perlengkapan", 120000),
        ("Biaya Internet & Wifi", 250000),
        ("Pembelian Sirup Tambahan", 160000),
    ]

    expense_count = 0
    for desc, total in expenses:
        days_ago = random.randint(0, 30)
        txn_date = (datetime.now() - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%S")
        r = await client.post(f"{BASE_URL}/api/v1/finance/expense", headers=headers, json={
            "transaction_type": "expense",
            "category": "raw_material" if "Pembelian" in desc else "operational",
            "total_amount": str(total),
            "transaction_date": txn_date,
            "payment_method": random.choice(["cash", "transfer"]),
            "description": desc,
            "items": [],
        })
        if r.status_code in (200, 201):
            expense_count += 1
        elif expense_count == 0:
            print(f"   ⚠️ Expense error sample: {r.status_code} {r.text}")

    print(f"   ✅ {income_count} transaksi pemasukan ditambahkan")
    print(f"   ✅ {expense_count} transaksi pengeluaran ditambahkan")


async def main():
    print("=" * 60)
    print("  🌱 MITRA DEMO SEED — Kopi Nusantara")
    print("=" * 60)

    async with httpx.AsyncClient(timeout=30.0) as client:
        token, tenant_id = await register_or_login(client)
        headers = {
            "Authorization": f"Bearer {token}",
            "X-Tenant-ID": tenant_id,
        }
        print(f"   Tenant ID : {tenant_id}")

        prod_ids = await seed_products(client, headers)
        await seed_suppliers(client, headers)
        await seed_stock_movements(client, headers, prod_ids)
        await seed_transactions(client, headers, prod_ids)

    print("\n" + "=" * 60)
    print("  ✅ SEED SELESAI! Gunakan kredensial berikut:")
    print("=" * 60)
    print(f"  Email    : {DEMO_EMAIL}")
    print(f"  Password : {DEMO_PASSWORD}")
    print(f"  Tenant ID: {tenant_id}")
    print(f"  Bisnis   : {DEMO_BUSINESS}")
    print()
    print("  Swagger UI  : http://127.0.0.1:8000/docs")
    print("  Login API   : POST /api/v1/auth/login")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
