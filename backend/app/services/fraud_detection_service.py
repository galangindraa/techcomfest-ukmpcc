"""
Hybrid AI Fraud Guard Engine for MITRA POS & UMKM Operations.

Layer 1 (Deterministic Statistical & Cross-Table Rules):
- Inventory Shrinkage vs BOM Sales Usage (MANUAL_OUT / WASTE / negative ADJUSTMENT)
- Supplier Expense Price Mark-up & Statistical Expense Spike (Z-score & baseline comparison)
- Duplicate Expense / Invoice Detection (matching nominal & store within 72 hours)
- Cashier Operational Anomaly (high cancel/void rate, off-hours cash transactions, shift cross-check)
- Cash Leakage Ratio Anomaly (expense-to-revenue spike or cash-vs-digital drop)

Layer 2 (Explainable AI Summary):
- Generates an owner-friendly Indonesian executive audit narrative using Gemini when available,
  with a fast, data-grounded deterministic fallback so audits always succeed reliably.
"""

from __future__ import annotations

import math
import re
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.database.base import utc_now
from app.models.attendance import Attendance
from app.models.branch import Branch
from app.models.customer_order import CustomerOrder
from app.models.fraud_alert import FraudAlert
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.receipt import Receipt
from app.models.transaction import Transaction, TransactionItem
from app.models.user import User


def _fmt_idr(amount: float | Decimal) -> str:
    val = int(round(float(amount or 0)))
    return f"Rp{val:,}".replace(",", ".")


def _fmt_qty(val: float | Decimal) -> str:
    num = float(val or 0)
    if abs(num - round(num)) < 0.001:
        return f"{int(round(num)):,}".replace(",", ".")
    return f"{num:,.2f}".replace(",", ".")


def _normalize_text(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", (text or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _severity_from_score(score: int) -> str:
    if score >= 75:
        return "HIGH"
    if score >= 45:
        return "MEDIUM"
    return "LOW"


def _convert_unit_price(base_price: float, base_unit: Optional[str], target_unit: Optional[str]) -> Optional[float]:
    """Converts a catalog purchase_price from base_unit to target_unit when units are compatible."""
    u1 = (base_unit or "").strip().lower()
    u2 = (target_unit or "").strip().lower()
    if not u1 or not u2 or u1 == u2:
        return base_price

    mass_g = {"g", "gr", "gram"}
    mass_kg = {"kg", "kilogram", "kilo"}
    vol_ml = {"ml", "milliliter"}
    vol_l = {"l", "ltr", "liter", "litre"}

    if u1 in mass_g and u2 in mass_kg:
        return base_price * 1000.0
    if u1 in mass_kg and u2 in mass_g:
        return base_price / 1000.0
    if u1 in vol_ml and u2 in vol_l:
        return base_price * 1000.0
    if u1 in vol_l and u2 in vol_ml:
        return base_price / 1000.0
    if u1 in mass_g and u2 in mass_g:
        return base_price
    if u1 in mass_kg and u2 in mass_kg:
        return base_price
    if u1 in vol_ml and u2 in vol_ml:
        return base_price
    if u1 in vol_l and u2 in vol_l:
        return base_price
    return None


class FraudDetectionService:
    """Runs deterministic statistical anomaly checks and Explainable AI summaries per branch."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def _resolve_branch_name(self, branch_id: Optional[str]) -> Optional[str]:
        if not branch_id:
            return None
        branch = await self.db.get(Branch, branch_id)
        return branch.name if branch else None

    async def _load_staff_by_date(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        since: datetime,
    ) -> Dict[str, List[str]]:
        stmt = select(Attendance).where(
            Attendance.tenant_id == tenant_id,
            Attendance.attendance_date >= since.date(),
        )
        if branch_id:
            stmt = stmt.where(Attendance.branch_id == branch_id)
        rows = (await self.db.scalars(stmt.limit(300))).all()
        by_day: Dict[str, List[str]] = defaultdict(list)
        for att in rows:
            key = att.attendance_date.isoformat()
            if att.employee_name and att.employee_name not in by_day[key]:
                by_day[key].append(att.employee_name)
        return by_day

    async def _detect_inventory_shrinkage(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        since: datetime,
        staff_by_date: Dict[str, List[str]],
    ) -> List[Dict[str, Any]]:
        stmt = select(InventoryMovement).where(
            InventoryMovement.tenant_id == tenant_id,
            InventoryMovement.created_at >= since,
        )
        if branch_id:
            stmt = stmt.where(InventoryMovement.branch_id == branch_id)
        movements = (await self.db.scalars(stmt.order_by(InventoryMovement.created_at.desc()).limit(1000))).all()
        if not movements:
            return []

        product_ids = {m.product_id for m in movements if m.product_id}
        products = (
            await self.db.scalars(select(Product).where(Product.id.in_(product_ids)))
        ).all() if product_ids else []
        prod_map = {p.id: p for p in products}

        sale_usage: Dict[str, float] = defaultdict(float)
        manual_loss: Dict[str, float] = defaultdict(float)
        loss_events: Dict[str, List[InventoryMovement]] = defaultdict(list)

        for m in movements:
            mtype = (m.movement_type or "").upper()
            qty = abs(float(m.quantity or 0))
            if qty <= 0:
                continue
            if mtype == "SALE":
                sale_usage[m.product_id] += qty
            elif mtype in {"MANUAL_OUT", "WASTE"}:
                manual_loss[m.product_id] += qty
                loss_events[m.product_id].append(m)
            elif mtype == "ADJUSTMENT" and float(m.new_stock or 0) < float(m.previous_stock or 0):
                diff = float(m.previous_stock or 0) - float(m.new_stock or 0)
                manual_loss[m.product_id] += diff
                loss_events[m.product_id].append(m)

        findings: List[Dict[str, Any]] = []
        for pid, loss_qty in manual_loss.items():
            prod = prod_map.get(pid)
            if not prod:
                continue
            sold_qty = sale_usage.get(pid, 0.0)
            unit_cost = float(prod.purchase_price or 0)
            # Handle gram/ml unit purchase_price stored per pack/kg vs per unit gracefully
            est_loss = round(loss_qty * unit_cost, 2)
            # If unit_cost looks like per-package (>= 10000) while unit is gr/ml and loss_qty > 50, normalize per 1000
            unit_lower = (prod.unit or "").strip().lower()
            if unit_lower in {"gr", "gram", "g", "ml"} and unit_cost >= 5000 and loss_qty >= 50:
                est_loss = round((loss_qty / 1000.0) * unit_cost, 2)

            ratio_pct = round((loss_qty / max(sold_qty, 1.0)) * 100.0, 1) if sold_qty > 0 else 100.0
            if (sold_qty > 0 and ratio_pct < 25.0 and est_loss < 35000) or (sold_qty == 0 and est_loss < 25000 and len(loss_events[pid]) < 2):
                continue

            events = loss_events[pid]
            latest_ev = events[0]
            shift_day = latest_ev.created_at.date().isoformat() if latest_ev.created_at else ""
            staff_list = staff_by_date.get(shift_day, [])

            score = 62
            if est_loss >= 75000 or ratio_pct >= 60:
                score = 86
            elif est_loss >= 35000 or ratio_pct >= 35:
                score = 74

            notes_sample = [e.notes for e in events[:3] if e.notes]
            findings.append(
                {
                    "fingerprint": f"BOM_SHRINKAGE:{branch_id or 'all'}:{pid}",
                    "category": "INVENTORY_SHRINKAGE",
                    "rule_code": "BOM_MANUAL_OUT_SPIKE",
                    "severity": _severity_from_score(score),
                    "risk_score": score,
                    "title": f"Selisih Pemakaian Stok {prod.name} Tidak Sesuai Penjualan BOM",
                    "description": (
                        f"Tercatat pengurangan stok non-penjualan sebesar {_fmt_qty(loss_qty)} {prod.unit} "
                        f"({len(events)} kejadian) pada {prod.name}, sedangkan pemakaian dari penjualan POS tercatat "
                        f"{_fmt_qty(sold_qty)} {prod.unit}. Estimasi nilai kebocoran {_fmt_idr(est_loss)}."
                    ),
                    "ai_explanation": (
                        f"Pengurangan stok manual/waste pada {prod.name} melonjak di luar pola penjualan resep BOM. "
                        f"Pola ini sering menjadi sinyal transaksi tunai tidak diinput ke kasir (skimming) atau takaran tidak standar. "
                        f"Saran: lakukan stock opname fisik {prod.name} hari ini dan cocokkan CCTV area bar pada tanggal {shift_day or 'terkait'}."
                    ),
                    "estimated_loss": Decimal(str(round(est_loss, 2))),
                    "evidence_json": {
                        "product_name": prod.name,
                        "unit": prod.unit,
                        "unexplained_out_qty": round(loss_qty, 2),
                        "bom_sale_qty": round(sold_qty, 2),
                        "variance_ratio_pct": ratio_pct,
                        "event_count": len(events),
                        "latest_date": shift_day,
                        "staff_on_shift": staff_list,
                        "notes": notes_sample,
                    },
                }
            )

        findings.sort(key=lambda f: f["risk_score"], reverse=True)
        return findings[:4]

    async def _detect_receipt_and_expense_fraud(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        since: datetime,
    ) -> List[Dict[str, Any]]:
        stmt = select(Transaction).where(
            Transaction.tenant_id == tenant_id,
            Transaction.transaction_type == "expense",
            Transaction.created_at >= since,
        )
        if branch_id:
            stmt = stmt.where(Transaction.branch_id == branch_id)
        expenses = (
            await self.db.scalars(stmt.order_by(Transaction.created_at.desc()).limit(300))
        ).all()
        if not expenses:
            return []

        findings: List[Dict[str, Any]] = []

        # 1. Duplicate Expense / Receipt detection within 72 hours
        seen_dupes: set[str] = set()
        for i, tx in enumerate(expenses):
            amt = float(tx.total_amount or 0)
            if amt < 20000:
                continue
            desc_norm = _normalize_text(tx.description or tx.category or "")
            for other in expenses[i + 1 :]:
                other_amt = float(other.total_amount or 0)
                if abs(amt - other_amt) > 1.0:
                    continue
                t1 = tx.created_at or utc_now()
                t2 = other.created_at or utc_now()
                hours_apart = abs((t1 - t2).total_seconds()) / 3600.0
                if hours_apart > 72.0:
                    continue
                other_desc = _normalize_text(other.description or other.category or "")
                # Same amount within 72h and either same category or overlapping description keywords
                words1 = {w for w in desc_norm.split() if len(w) > 2}
                words2 = {w for w in other_desc.split() if len(w) > 2}
                overlap = len(words1 & words2) > 0 if (words1 and words2) else (tx.category == other.category)
                if not overlap:
                    continue

                pair_key = ":".join(sorted([tx.transaction_number, other.transaction_number]))
                if pair_key in seen_dupes:
                    continue
                seen_dupes.add(pair_key)

                score = 88 if hours_apart <= 24 else 76
                findings.append(
                    {
                        "fingerprint": f"EXPENSE_DUPLICATE:{branch_id or 'all'}:{pair_key}",
                        "category": "RECEIPT_FRAUD",
                        "rule_code": "RECEIPT_DUPLICATE",
                        "severity": _severity_from_score(score),
                        "risk_score": score,
                        "title": f"Indikasi Nota Belanja Ganda ({_fmt_idr(amt)})",
                        "description": (
                            f"Ditemukan dua pencatatan pengeluaran dengan nominal identik {_fmt_idr(amt)} "
                            f"dalam rentang {hours_apart:.1f} jam ({tx.transaction_number} dan {other.transaction_number}): "
                            f"'{tx.description or tx.category}'."
                        ),
                        "ai_explanation": (
                            f"Dua transaksi pengeluaran identik sebesar {_fmt_idr(amt)} dalam waktu berdekatan sangat berisiko "
                            f"sebagai klaim reimbursement ganda atau foto nota yang diunggah ulang. "
                            f"Saran: minta bukti fisik nota asli dari kedua transaksi dan batalkan salah satunya jika terbukti ganda."
                        ),
                        "estimated_loss": Decimal(str(round(amt, 2))),
                        "evidence_json": {
                            "transaction_numbers": [tx.transaction_number, other.transaction_number],
                            "duplicate_amount": amt,
                            "hours_apart": round(hours_apart, 1),
                            "descriptions": [tx.description or "", other.description or ""],
                            "sources": [tx.source, other.source],
                        },
                    }
                )
                break

        # 2. Item Unit Price Mark-up vs Raw Material Purchase Price OR Historical Item Median
        raw_products = (
            await self.db.scalars(
                select(Product).where(
                    Product.tenant_id == tenant_id,
                    Product.purchase_price > Decimal("0"),
                )
            )
        ).all()
        prod_price_index: List[Tuple[str, Product]] = [
            (_normalize_text(p.name), p) for p in raw_products if p.name
        ]

        # Build historical price map per normalized item name
        item_price_history: Dict[str, List[float]] = defaultdict(list)
        all_expense_items: List[Tuple[Transaction, TransactionItem]] = []
        for tx in expenses:
            for item in tx.items or []:
                up = float(item.unit_price or 0)
                if up > 0:
                    norm_name = _normalize_text(item.item_name)
                    if norm_name:
                        item_price_history[norm_name].append(up)
                    all_expense_items.append((tx, item))

        markup_flagged: set[str] = set()
        for tx, item in all_expense_items:
            actual_unit_price = float(item.unit_price or 0)
            qty = float(item.quantity or 1)
            if actual_unit_price <= 0:
                continue
            norm_name = _normalize_text(item.item_name)
            if not norm_name or norm_name in markup_flagged:
                continue

            baseline_price = 0.0
            baseline_source = ""
            # Match against catalog purchase_price first (unit-aware conversion)
            for p_norm, prod in prod_price_index:
                if p_norm and (p_norm in norm_name or norm_name in p_norm):
                    p_cost = float(prod.purchase_price or 0)
                    if p_cost > 0:
                        converted = _convert_unit_price(p_cost, prod.unit, item.unit)
                        if converted and converted > 0:
                            baseline_price = converted
                            baseline_source = f"harga beli standar katalog ({prod.name})"
                            break

            # Fallback to historical minimum/median from expense items if >= 2 occurrences
            hist = sorted(item_price_history.get(norm_name, []))
            if baseline_price <= 0 and len(hist) >= 2:
                baseline_price = hist[len(hist) // 2]
                baseline_source = "median harga beli 30 hari terakhir"

            if baseline_price <= 0:
                continue
            pct_increase = ((actual_unit_price - baseline_price) / baseline_price) * 100.0
            excess_loss = round((actual_unit_price - baseline_price) * max(qty, 1.0), 2)
            if pct_increase < 28.0 or excess_loss < 15000:
                continue

            markup_flagged.add(norm_name)
            score = 84 if pct_increase >= 50.0 else 72
            findings.append(
                {
                    "fingerprint": f"RECEIPT_MARKUP:{branch_id or 'all'}:{tx.transaction_number}:{norm_name[:40]}",
                    "category": "RECEIPT_FRAUD",
                    "rule_code": "RECEIPT_PRICE_MARKUP",
                    "severity": _severity_from_score(score),
                    "risk_score": score,
                    "title": f"Indikasi Mark-up Harga Belanja: {item.item_name} (+{pct_increase:.0f}%)",
                    "description": (
                        f"Pada transaksi {tx.transaction_number}, harga satuan {item.item_name} tercatat "
                        f"{_fmt_idr(actual_unit_price)}/{item.unit} untuk {_fmt_qty(qty)} {item.unit}, "
                        f"lebih tinggi {pct_increase:.1f}% dari {baseline_source} sebesar {_fmt_idr(baseline_price)}. "
                        f"Selisih lebih bayar {_fmt_idr(excess_loss)}."
                    ),
                    "ai_explanation": (
                        f"Lonjakan harga beli {item.item_name} sebesar +{pct_increase:.1f}% melampaui batas wajar inflasi bahan baku (25%). "
                        f"Saran: verifikasi langsung harga ke supplier atau bandingkan nota fisik dengan daftar harga resmi sebelum menyetujui penggantian dana."
                    ),
                    "estimated_loss": Decimal(str(excess_loss)),
                    "evidence_json": {
                        "transaction_number": tx.transaction_number,
                        "item_name": item.item_name,
                        "actual_unit_price": actual_unit_price,
                        "baseline_unit_price": baseline_price,
                        "increase_pct": round(pct_increase, 1),
                        "quantity": qty,
                        "unit": item.unit,
                        "baseline_source": baseline_source,
                    },
                }
            )

        # 3. Statistical Expense Spike (Z-score >= 1.85 across >= 4 expenses)
        amounts = [float(tx.total_amount or 0) for tx in expenses if float(tx.total_amount or 0) > 0]
        if len(amounts) >= 4:
            mean_amt = sum(amounts) / len(amounts)
            variance = sum((x - mean_amt) ** 2 for x in amounts) / len(amounts)
            std_amt = math.sqrt(variance)
            if std_amt > 0:
                for tx in expenses[:15]:
                    val = float(tx.total_amount or 0)
                    z_score = (val - mean_amt) / std_amt
                    if z_score >= 1.85 and val >= mean_amt * 2.2 and val >= 200000:
                        score = 78 if z_score >= 2.4 else 64
                        findings.append(
                            {
                                "fingerprint": f"EXPENSE_ZSCORE:{branch_id or 'all'}:{tx.transaction_number}",
                                "category": "CASH_LEAKAGE",
                                "rule_code": "EXPENSE_ZSCORE_SPIKE",
                                "severity": _severity_from_score(score),
                                "risk_score": score,
                                "title": f"Lonjakan Pengeluaran Tidak Wajar ({_fmt_idr(val)})",
                                "description": (
                                    f"Transaksi {tx.transaction_number} ('{tx.description or tx.category}') senilai {_fmt_idr(val)} "
                                    f"berada pada Z-score {z_score:.2f} di atas rata-rata pengeluaran cabang ({_fmt_idr(mean_amt)})."
                                ),
                                "ai_explanation": (
                                    f"Nominal pengeluaran ini jauh melampaui pola belanja rutin cabang. "
                                    f"Pastikan pengeluaran besar ini memang disetujui owner dan memiliki bukti foto nota resmi."
                                ),
                                "estimated_loss": Decimal(str(round(max(0.0, val - mean_amt), 2))),
                                "evidence_json": {
                                    "transaction_number": tx.transaction_number,
                                    "amount": val,
                                    "mean_expense": round(mean_amt, 2),
                                    "z_score": round(z_score, 2),
                                    "description": tx.description or "",
                                },
                            }
                        )
                        break

        return findings[:5]

    async def _detect_cashier_and_order_anomalies(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        since: datetime,
        staff_by_date: Dict[str, List[str]],
    ) -> List[Dict[str, Any]]:
        findings: List[Dict[str, Any]] = []

        # 1. Cancelled Order Rate Anomaly
        order_stmt = select(CustomerOrder).where(
            CustomerOrder.tenant_id == tenant_id,
            CustomerOrder.created_at >= since,
        )
        if branch_id:
            order_stmt = order_stmt.where(CustomerOrder.branch_id == branch_id)
        orders = (await self.db.scalars(order_stmt.order_by(CustomerOrder.created_at.desc()).limit(400))).all()
        non_pending_orders = [o for o in orders if (o.status or "").upper() != "PENDING_PAYMENT"]
        cancelled_orders = [o for o in non_pending_orders if (o.status or "").upper() == "CANCELLED"]

        if len(cancelled_orders) >= 2:
            total_considered = max(len(non_pending_orders), 1)
            cancel_rate = (len(cancelled_orders) / total_considered) * 100.0
            cancel_value = sum(float(o.total_amount or 0) for o in cancelled_orders)
            if cancel_rate >= 15.0 or cancel_value >= 100000:
                score = 80 if (cancel_rate >= 30.0 or cancel_value >= 250000) else 66
                latest_cancel_day = (
                    cancelled_orders[0].created_at.date().isoformat()
                    if cancelled_orders[0].created_at
                    else ""
                )
                findings.append(
                    {
                        "fingerprint": f"HIGH_CANCEL_RATE:{branch_id or 'all'}",
                        "category": "CASHIER_ANOMALY",
                        "rule_code": "HIGH_CANCEL_RATE",
                        "severity": _severity_from_score(score),
                        "risk_score": score,
                        "title": f"Lonjakan Pembatalan Pesanan ({len(cancelled_orders)} Order / {cancel_rate:.0f}%)",
                        "description": (
                            f"Terdapat {len(cancelled_orders)} pesanan dibatalkan dari {total_considered} pesanan terproses "
                            f"({cancel_rate:.1f}%) dalam 30 hari terakhir dengan total nilai {_fmt_idr(cancel_value)}."
                        ),
                        "ai_explanation": (
                            "Rasio pembatalan order di atas 15% berisiko menjadi celah void fiktif, di mana pesanan tetap disajikan ke pelanggan "
                            "dan uang tunai diterima, tetapi status order dibatalkan di sistem. "
                            "Saran: terapkan wajib persetujuan owner/manager untuk setiap pembatalan di atas Rp50.000."
                        ),
                        "estimated_loss": Decimal(str(round(cancel_value, 2))),
                        "evidence_json": {
                            "cancelled_count": len(cancelled_orders),
                            "total_orders": total_considered,
                            "cancel_rate_pct": round(cancel_rate, 1),
                            "cancelled_value": cancel_value,
                            "sample_order_numbers": [o.order_number for o in cancelled_orders[:5]],
                            "staff_on_shift": staff_by_date.get(latest_cancel_day, []),
                        },
                    }
                )

        # 2. Off-hours (23:00 - 05:59 WIB) Cash Transactions
        tx_stmt = select(Transaction).where(
            Transaction.tenant_id == tenant_id,
            Transaction.created_at >= since,
        )
        if branch_id:
            tx_stmt = tx_stmt.where(Transaction.branch_id == branch_id)
        txs = (await self.db.scalars(tx_stmt.order_by(Transaction.created_at.desc()).limit(400))).all()

        off_hours_txs: List[Transaction] = []
        for tx in txs:
            if not tx.transaction_date:
                continue
            wib_dt = tx.transaction_date + timedelta(hours=7)
            if wib_dt.hour >= 23 or wib_dt.hour < 6:
                if (tx.payment_method or "").lower() == "cash" or tx.transaction_type == "expense":
                    off_hours_txs.append(tx)

        if off_hours_txs:
            total_off = sum(float(t.total_amount or 0) for t in off_hours_txs)
            score = 74 if (len(off_hours_txs) >= 2 or total_off >= 150000) else 56
            sample_wib = (off_hours_txs[0].transaction_date + timedelta(hours=7)).strftime("%d/%m %H:%M WIB")
            day_key = (off_hours_txs[0].transaction_date + timedelta(hours=7)).date().isoformat()
            findings.append(
                {
                    "fingerprint": f"AFTER_HOURS_TX:{branch_id or 'all'}",
                    "category": "CASHIER_ANOMALY",
                    "rule_code": "AFTER_HOURS_TX",
                    "severity": _severity_from_score(score),
                    "risk_score": score,
                    "title": f"Transaksi Tunai di Luar Jam Operasional ({len(off_hours_txs)} Kejadian)",
                    "description": (
                        f"Terdeteksi {len(off_hours_txs)} transaksi tunai/kas pada jam tidak wajar (23:00 sampai 05:59 WIB), "
                        f"terbaru pada {sample_wib} dengan akumulasi nilai {_fmt_idr(total_off)}."
                    ),
                    "ai_explanation": (
                        "Aktivitas pencatatan kas di luar jam buka kedai berisiko sebagai manipulasi tutup buku atau penarikan kas tanpa izin. "
                        "Saran: cek siapa yang memegang akses kasir pada jam tersebut dan aktifkan tutup shift terjadwal."
                    ),
                    "estimated_loss": Decimal(str(round(total_off, 2))),
                    "evidence_json": {
                        "count": len(off_hours_txs),
                        "total_amount": total_off,
                        "latest_time_wib": sample_wib,
                        "transaction_numbers": [t.transaction_number for t in off_hours_txs[:5]],
                        "staff_on_shift": staff_by_date.get(day_key, []),
                    },
                }
            )

        # 3. Cash Leakage / Expense vs Income Ratio Spike
        total_income = sum(float(t.total_amount or 0) for t in txs if t.transaction_type == "income")
        total_expense = sum(float(t.total_amount or 0) for t in txs if t.transaction_type == "expense")
        if total_income > 0 and total_expense > 0:
            exp_ratio = (total_expense / total_income) * 100.0
            if exp_ratio >= 80.0 and total_expense >= 250000:
                score = 72 if exp_ratio >= 100.0 else 58
                findings.append(
                    {
                        "fingerprint": f"EXPENSE_RATIO_SPIKE:{branch_id or 'all'}",
                        "category": "CASH_LEAKAGE",
                        "rule_code": "EXPENSE_REVENUE_RATIO",
                        "severity": _severity_from_score(score),
                        "risk_score": score,
                        "title": f"Rasio Pengeluaran Terhadap Omzet Terlalu Tinggi ({exp_ratio:.0f}%)",
                        "description": (
                            f"Total pengeluaran tercatat {_fmt_idr(total_expense)} dibandingkan pemasukan "
                            f"{_fmt_idr(total_income)} ({exp_ratio:.1f}%) dalam 30 hari terakhir."
                        ),
                        "ai_explanation": (
                            "Beban pengeluaran di atas 80% omzet menandakan adanya potensi kebocoran kas atau penjualan tunai yang belum seluruhnya masuk sistem. "
                            "Saran: audit nota belanja terbesar minggu ini dan cocokan setoran tunai harian dengan rekap POS."
                        ),
                        "estimated_loss": Decimal(str(round(max(0.0, total_expense - (total_income * 0.65)), 2))),
                        "evidence_json": {
                            "total_income": total_income,
                            "total_expense": total_expense,
                            "expense_ratio_pct": round(exp_ratio, 1),
                        },
                    }
                )

        return findings

    async def audit_uploaded_receipt(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        receipt_id: str,
        store_name: Optional[str],
        total_amount: float,
        items: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """
        Real-time fraud check invoked immediately when a receipt image is uploaded to OCR.
        Detects duplicate receipts/expenses and unit price markups, persisting FraudAlerts if found.
        """
        warnings: List[Dict[str, Any]] = []
        since = utc_now() - timedelta(days=14)
        amt = float(total_amount or 0)

        # 1. Duplicate check against recent expense transactions & confirmed/unverified receipts
        if amt >= 20000:
            tx_stmt = select(Transaction).where(
                Transaction.tenant_id == tenant_id,
                Transaction.transaction_type == "expense",
                Transaction.created_at >= since,
            )
            if branch_id:
                tx_stmt = tx_stmt.where(Transaction.branch_id == branch_id)
            recent_txs = (await self.db.scalars(tx_stmt.order_by(Transaction.created_at.desc()).limit(100))).all()
            for tx in recent_txs:
                if abs(float(tx.total_amount or 0) - amt) <= 1.0:
                    fp = f"OCR_DUPLICATE:{branch_id or 'all'}:{tx.transaction_number}:{int(round(amt))}"
                    warning = {
                        "fingerprint": fp,
                        "category": "RECEIPT_FRAUD",
                        "rule_code": "OCR_RECEIPT_DUPLICATE",
                        "severity": "HIGH",
                        "risk_score": 89,
                        "title": f"Peringatan OCR: Nota {_fmt_idr(amt)} Sudah Pernah Tercatat",
                        "description": (
                            f"Foto nota dari {store_name or 'Supplier'} senilai {_fmt_idr(amt)} cocok dengan "
                            f"transaksi pengeluaran {tx.transaction_number} yang sudah tercatat sebelumnya."
                        ),
                        "ai_explanation": (
                            "Sistem OCR mendeteksi nominal nota ini identik dengan pengeluaran yang sudah masuk Buku Kas dalam 14 hari terakhir. "
                            "Jangan konfirmasi ulang agar tidak terjadi pencatatan biaya ganda."
                        ),
                        "estimated_loss": Decimal(str(round(amt, 2))),
                        "evidence_json": {
                            "receipt_id": receipt_id,
                            "matched_transaction_number": tx.transaction_number,
                            "store_name": store_name,
                            "amount": amt,
                        },
                    }
                    warnings.append(warning)
                    break

        # 2. Item unit price mark-up check vs catalog raw materials
        raw_products = (
            await self.db.scalars(
                select(Product).where(
                    Product.tenant_id == tenant_id,
                    Product.purchase_price > Decimal("0"),
                )
            )
        ).all()
        prod_index = [(_normalize_text(p.name), p) for p in raw_products if p.name]

        for it in items or []:
            it_name = str(it.get("name") or "").strip()
            unit_price = float(it.get("unit_price") or 0)
            qty = float(it.get("quantity") or 1)
            if not it_name or unit_price <= 0:
                continue
            norm_it = _normalize_text(it_name)
            for p_norm, prod in prod_index:
                if p_norm and (p_norm in norm_it or norm_it in p_norm):
                    raw_cost = float(prod.purchase_price or 0)
                    base_cost = _convert_unit_price(raw_cost, prod.unit, it.get("unit")) if raw_cost > 0 else None
                    if base_cost and base_cost > 0:
                        pct = ((unit_price - base_cost) / base_cost) * 100.0
                        excess = round((unit_price - base_cost) * max(qty, 1.0), 2)
                        if pct >= 28.0 and excess >= 10000:
                            fp = f"OCR_MARKUP:{branch_id or 'all'}:{receipt_id}:{norm_it[:30]}"
                            warnings.append(
                                {
                                    "fingerprint": fp,
                                    "category": "RECEIPT_FRAUD",
                                    "rule_code": "OCR_PRICE_MARKUP",
                                    "severity": "HIGH" if pct >= 50.0 else "MEDIUM",
                                    "risk_score": 85 if pct >= 50.0 else 70,
                                    "title": f"Peringatan OCR: Harga {it_name} Naik +{pct:.0f}%",
                                    "description": (
                                        f"Pada foto nota {store_name or 'Supplier'}, {it_name} tercatat {_fmt_idr(unit_price)} "
                                        f"(standar katalog {_fmt_idr(base_cost)}, selisih lebih bayar {_fmt_idr(excess)})."
                                    ),
                                    "ai_explanation": (
                                        f"Harga satuan {it_name} pada foto nota melonjak +{pct:.1f}% di atas harga beli standar. "
                                        f"Periksa kembali apakah ada kenaikan resmi dari supplier atau indikasi mark-up sebelum mengonfirmasi pengeluaran."
                                    ),
                                    "estimated_loss": Decimal(str(excess)),
                                    "evidence_json": {
                                        "receipt_id": receipt_id,
                                        "item_name": it_name,
                                        "actual_unit_price": unit_price,
                                        "baseline_unit_price": base_cost,
                                        "increase_pct": round(pct, 1),
                                    },
                                }
                            )
                            break

        if warnings:
            await self._upsert_findings(tenant_id=tenant_id, branch_id=branch_id, findings=warnings)
        return warnings

    async def _upsert_findings(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        findings: List[Dict[str, Any]],
    ) -> List[FraudAlert]:
        now = utc_now()
        touched: List[FraudAlert] = []
        for f in findings:
            existing = await self.db.scalar(
                select(FraudAlert).where(
                    FraudAlert.tenant_id == tenant_id,
                    FraudAlert.fingerprint == f["fingerprint"],
                )
            )
            if existing:
                # Respect owner's decision if already marked RESOLVED or FALSE_POSITIVE
                if existing.status in {"RESOLVED", "FALSE_POSITIVE"}:
                    touched.append(existing)
                    continue
                existing.severity = f["severity"]
                existing.risk_score = f["risk_score"]
                existing.title = f["title"]
                existing.description = f["description"]
                existing.ai_explanation = f["ai_explanation"]
                existing.estimated_loss = f["estimated_loss"]
                existing.evidence_json = f["evidence_json"]
                existing.detected_at = now
                touched.append(existing)
            else:
                alert = FraudAlert(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant_id,
                    branch_id=branch_id,
                    fingerprint=f["fingerprint"],
                    category=f["category"],
                    rule_code=f["rule_code"],
                    severity=f["severity"],
                    risk_score=f["risk_score"],
                    title=f["title"],
                    description=f["description"],
                    ai_explanation=f["ai_explanation"],
                    estimated_loss=f["estimated_loss"],
                    evidence_json=f["evidence_json"],
                    status="OPEN",
                    detected_at=now,
                )
                self.db.add(alert)
                touched.append(alert)
        await self.db.flush()
        return touched

    async def _build_ai_summary(
        self,
        branch_name: Optional[str],
        open_alerts: List[FraudAlert],
        risk_score: int,
        total_loss: float,
    ) -> str:
        scope = branch_name or "cabang aktif"
        if not open_alerts:
            return (
                f"Kondisi operasional {scope} saat ini aman (Skor Risiko {risk_score}/100). "
                f"Tidak ditemukan anomali stok bahan baku, nota belanja ganda, mark-up harga, maupun pembatalan transaksi tidak wajar dalam 30 hari terakhir."
            )

        high_cnt = sum(1 for a in open_alerts if a.severity == "HIGH")
        med_cnt = sum(1 for a in open_alerts if a.severity == "MEDIUM")
        top_titles = "; ".join(a.title for a in open_alerts[:3])

        deterministic = (
            f"Audit Hybrid AI pada {scope} menemukan {len(open_alerts)} indikasi anomali aktif "
            f"({high_cnt} risiko tinggi, {med_cnt} risiko sedang) dengan estimasi potensi kebocoran {_fmt_idr(total_loss)}. "
            f"Prioritas utama untuk dicek owner: {top_titles}. "
            f"Gunakan tombol Investigasi atau Tandai Selesai pada setiap temuan setelah melakukan verifikasi fisik dan bukti nota."
        )

        # Optional Layer-2 Gemini narrative polish (fast timeout, never fails the endpoint)
        try:
            from app.integrations.gemini.client import GeminiClient

            client = GeminiClient()
            if getattr(client, "client", None) is not None:
                bullets = "\n".join(
                    f"- [{a.severity} | Skor {a.risk_score}] {a.title}: {a.description}"
                    for a in open_alerts[:4]
                )
                prompt = (
                    f"Buat ringkasan eksekutif audit fraud singkat (maksimal 3 kalimat, bahasa Indonesia natural, "
                    f"tanpa em-dash, tanpa emoji, tanpa tanda seru) untuk pemilik kedai pada {scope}.\n"
                    f"Skor Risiko Keseluruhan: {risk_score}/100. Estimasi potensi kebocoran: {_fmt_idr(total_loss)}.\n"
                    f"Temuan:\n{bullets}"
                )
                polished = await client.generate_text(prompt=prompt)
                if polished and len(polished.strip()) >= 30:
                    return polished.strip().replace("—", ", ").replace("!", ".")
        except Exception as exc:
            logger.debug("Fraud AI narrative fallback used: %s", exc)

        return deterministic

    async def run_branch_audit(
        self,
        tenant_id: str,
        branch_id: Optional[str] = None,
        lookback_days: int = 30,
    ) -> Dict[str, Any]:
        """Executes full Layer-1 statistical rules + Layer-2 AI explanation and persists results."""
        since = utc_now() - timedelta(days=max(7, min(90, lookback_days)))
        staff_by_date = await self._load_staff_by_date(tenant_id, branch_id, since)

        findings: List[Dict[str, Any]] = []
        findings.extend(await self._detect_inventory_shrinkage(tenant_id, branch_id, since, staff_by_date))
        findings.extend(await self._detect_receipt_and_expense_fraud(tenant_id, branch_id, since))
        findings.extend(await self._detect_cashier_and_order_anomalies(tenant_id, branch_id, since, staff_by_date))

        if findings:
            await self._upsert_findings(tenant_id=tenant_id, branch_id=branch_id, findings=findings)

        return await self.get_overview(tenant_id=tenant_id, branch_id=branch_id, auto_scan_if_empty=False)

    async def get_overview(
        self,
        tenant_id: str,
        branch_id: Optional[str] = None,
        auto_scan_if_empty: bool = True,
    ) -> Dict[str, Any]:
        stmt = select(FraudAlert).where(FraudAlert.tenant_id == tenant_id)
        if branch_id:
            stmt = stmt.where(
                (FraudAlert.branch_id == branch_id) | (FraudAlert.branch_id.is_(None))
            )
        alerts = (
            await self.db.scalars(
                stmt.order_by(FraudAlert.risk_score.desc(), FraudAlert.detected_at.desc()).limit(100)
            )
        ).all()

        if not alerts and auto_scan_if_empty:
            return await self.run_branch_audit(tenant_id=tenant_id, branch_id=branch_id)

        branch_name = await self._resolve_branch_name(branch_id)

        # Lookup reviewer names if any (lightweight column projection, avoids eager relationship loads)
        reviewer_ids = {a.reviewed_by for a in alerts if a.reviewed_by}
        reviewer_map: Dict[str, str] = {}
        if reviewer_ids:
            u_rows = (
                await self.db.execute(
                    select(User.id, User.name, User.email).where(User.id.in_(reviewer_ids))
                )
            ).all()
            reviewer_map = {r.id: (r.name or r.email) for r in u_rows}

        open_alerts = [a for a in alerts if a.status in {"OPEN", "INVESTIGATING"}]
        high_count = sum(1 for a in open_alerts if a.severity == "HIGH")
        medium_count = sum(1 for a in open_alerts if a.severity == "MEDIUM")
        low_count = sum(1 for a in open_alerts if a.severity == "LOW")
        total_estimated_loss = sum(float(a.estimated_loss or 0) for a in open_alerts)

        if not open_alerts:
            overall_risk = 8
        else:
            max_score = max(a.risk_score for a in open_alerts)
            bonus = min(14, max(0, len(open_alerts) - 1) * 5)
            overall_risk = min(98, max_score + bonus)

        risk_level = "KRITIS" if overall_risk >= 75 else ("WASPADA" if overall_risk >= 40 else "AMAN")

        by_category: Dict[str, int] = {
            "INVENTORY_SHRINKAGE": 0,
            "CASHIER_ANOMALY": 0,
            "RECEIPT_FRAUD": 0,
            "CASH_LEAKAGE": 0,
        }
        for a in open_alerts:
            by_category[a.category] = by_category.get(a.category, 0) + 1

        ai_summary = await self._build_ai_summary(
            branch_name=branch_name,
            open_alerts=open_alerts,
            risk_score=overall_risk,
            total_loss=total_estimated_loss,
        )

        last_scanned_at = (
            max((a.detected_at for a in alerts if a.detected_at), default=utc_now()).isoformat()
            if alerts
            else utc_now().isoformat()
        )

        return {
            "branch_id": branch_id,
            "branch_name": branch_name,
            "risk_score": overall_risk,
            "risk_level": risk_level,
            "open_count": len(open_alerts),
            "high_count": high_count,
            "medium_count": medium_count,
            "low_count": low_count,
            "resolved_count": sum(1 for a in alerts if a.status in {"RESOLVED", "FALSE_POSITIVE"}),
            "estimated_total_loss": round(total_estimated_loss, 2),
            "category_counts": by_category,
            "ai_summary": ai_summary,
            "last_scanned_at": last_scanned_at,
            "alerts": [
                {
                    "id": a.id,
                    "branch_id": a.branch_id,
                    "category": a.category,
                    "rule_code": a.rule_code,
                    "severity": a.severity,
                    "risk_score": a.risk_score,
                    "title": a.title,
                    "description": a.description,
                    "ai_explanation": a.ai_explanation,
                    "estimated_loss": float(a.estimated_loss or 0),
                    "evidence": a.evidence_json or {},
                    "status": a.status,
                    "detected_at": a.detected_at.isoformat() if a.detected_at else None,
                    "reviewed_by_name": reviewer_map.get(a.reviewed_by) if a.reviewed_by else None,
                    "reviewed_at": a.reviewed_at.isoformat() if a.reviewed_at else None,
                    "review_notes": a.review_notes,
                }
                for a in alerts
            ],
        }
