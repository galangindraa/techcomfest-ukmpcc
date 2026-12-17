"""
Interactive WhatsApp Simulator for MITRA.
Simulates inbound WhatsApp messages via WAHA webhook payload without needing an external WhatsApp device.
"""
import sys
import uuid
import httpx

WEBHOOK_URL = "http://127.0.0.1:8000/api/v1/integrations/whatsapp/webhook"

def main():
    print("=" * 60)
    print(" 🤖 MITRA WHATSAPP SIMULATOR (Interaksi Natural Language)")
    print("=" * 60)
    print("Script ini mensimulasikan pesan WhatsApp yang masuk ke sistem MITRA.")
    print("Ketik 'keluar' atau 'exit' untuk mengakhiri sesi.\n")

    phone = input("Masukkan Nomor WhatsApp Anda [default: 08123456789]: ").strip()
    if not phone:
        phone = "08123456789"

    # Normalize phone
    clean_phone = "".join(filter(str.isdigit, phone))
    print(f"\n✅ Terhubung sebagai WhatsApp: {clean_phone}")
    print("Contoh yang bisa Anda ketik:")
    print("  - Beli biji kopi 2 kg seharga 170 ribu")
    print("  - Berapa stok biji kopi sekarang?")
    print("  - Coba prediksi bahan baku apa yang akan habis minggu depan")
    print("  - Berapa pemasukan minggu ini?")
    print("  - Tolong siapkan pemesanan stok ke supplier\n" + "-" * 60)

    with httpx.Client(timeout=30.0) as client:
        while True:
            try:
                msg = input("\nAnda (WhatsApp) > ").strip()
            except (KeyboardInterrupt, EOFError):
                print("\nKeluar dari simulator.")
                break

            if not msg:
                continue

            if msg.lower() in ("exit", "keluar", "q"):
                print("Sesi simulator selesai. Sampai jumpa!")
                break

            payload = {
                "event": "message",
                "session": "default",
                "payload": {
                    "id": f"msg_{uuid.uuid4().hex[:12]}",
                    "from": f"{clean_phone}@c.us",
                    "body": msg,
                    "hasMedia": False,
                },
            }

            try:
                res = client.post(WEBHOOK_URL, json=payload)
                if res.status_code == 200:
                    data = res.json()
                    reply = data.get("reply", "Tidak ada balasan.")
                    agent = data.get("agent", "Agent")
                    intent = data.get("intent", "Intent")
                    print(f"\n🤖 MITRA [{agent} | {intent}]:")
                    print(reply)
                else:
                    print(f"\n❌ Error {res.status_code}: {res.text}")
            except Exception as exc:
                print(f"\n❌ Gagal menghubungi backend MITRA di {WEBHOOK_URL}: {exc}")
                print("Pastikan server FastAPI sedang berjalan: uvicorn app.main:app --reload")

if __name__ == "__main__":
    main()
