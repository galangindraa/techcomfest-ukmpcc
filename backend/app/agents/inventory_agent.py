from typing import Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from app.agents.state import MITRAState
from app.agents.tools.inventory_tools import (
    add_stock_tool,
    get_low_or_depleted_stock_tool,
    get_stock_tool,
    predict_stock_tool,
    reduce_stock_tool,
)


async def inventory_agent_node(state: MITRAState, session: AsyncSession) -> MITRAState:
    """Inventory agent node: stock queries, additions, deductions, and depletion predictions."""
    intent = state.get("intent", "")
    entities = state.get("extracted_entities", {})
    tenant_id = state["tenant_id"]
    branch_id = state.get("branch_id")
    branch_name = state.get("branch_name")
    scope_suffix = f" ({branch_name})" if branch_name else ""
    user_id = state["user_id"]

    source_text = state.get("user_message", "")
    product_name = entities.get("product_name") or ("biji kopi" if "biji kopi" in source_text.lower() else "")
    quantity = entities.get("quantity", 1.0)
    unit = entities.get("unit", "kg")

    state["agent_name"] = "inventory_agent"

    is_prediction_query = any(
        w in source_text.lower()
        for w in ["prediksi", "kapan habis", "minggu depan", "sabtu depan", "ramalan", "estimasi habis", "akan habis"]
    )
    is_low_stock_query = any(
        w in source_text.lower()
        for w in ["hampir habis", "mau habis", "akan habis", "menipis", "kritis", "stok sedikit", "bahan apa yang"]
    )

    if is_prediction_query or intent == "inventory_prediction":
        pred_res = await predict_stock_tool(session, tenant_id, days_ahead=7, branch_id=branch_id)
        at_risk = [p for p in pred_res.get("predictions", []) if p.get("will_deplete") or p.get("alert_level") in ("depleted", "critical", "warning")]
        if at_risk:
            lines = [f"**Prediksi Stok 7 Hari ke Depan{scope_suffix}:**\n"]
            for idx, item in enumerate(at_risk[:8], 1):
                days_txt = (
                    "habis sekarang"
                    if item["alert_level"] == "depleted"
                    else f"sekitar {item['estimated_days_left']} hari lagi" if item.get("estimated_days_left") is not None else "di bawah minimum"
                )
                lines.append(
                    f"{idx}. **{item['product_name']}**: sisa **{item['current_stock']:g} {item['unit']}** "
                    f"(perkiraan habis: **{days_txt}**, saran restock: **{item['reorder_qty']:g} {item['unit']}**)"
                )
            lines.append("\nMau sekalian bikin draft Purchase Order? Ketik `pesan stok <nama produk>` ya.")
            state["agent_result"] = pred_res
            state["final_response"] = "\n".join(lines)
            return state
        if not is_low_stock_query:
            state["agent_result"] = pred_res
            state["final_response"] = f"Melihat pemakaian 7 hari ke depan{scope_suffix}, semua stok masih aman."
            return state

    if is_low_stock_query:
        low_res = await get_low_or_depleted_stock_tool(session, tenant_id, branch_id=branch_id)
        raw_items = [it for it in low_res.get("items", []) if it["product_type"] in ("raw_material", "general")]
        if raw_items:
            lines = [f"**Daftar Bahan yang Stoknya Menipis{scope_suffix}:**\n"]
            for idx, it in enumerate(raw_items, 1):
                status_icon = "**Habis / Kritis**" if it["is_exhausted"] else "**Menipis**"
                days_part = f", perkiraan {it['days_left']} hari" if it.get("days_left") is not None else ""
                lines.append(
                    f"{idx}. **{it['product_name']}**: sisa **{it['current_stock']:g} {it['unit']}** "
                    f"(minimum: {it['minimum_stock']:g} {it['unit']}{days_part}) | {status_icon}"
                )
            lines.append("\nSebaiknya segera restock ya. Ketik `Tolong siapkan pemesanan stok ke supplier` kalau mau langsung dibuatkan draft Purchase Order.")
            state["agent_result"] = low_res
            state["final_response"] = "\n".join(lines)
            return state
        else:
            state["final_response"] = f"Semua stok bahan baku{scope_suffix} masih aman di atas batas minimum."
            return state

    elif intent == "inventory_inquiry":
        result = await get_stock_tool(session, tenant_id, product_name, source_text=source_text, branch_id=branch_id)
        state["agent_result"] = result
        if result.get("status") == "success":
            stock_val = result["current_stock"]
            min_val = result["minimum_stock"]
            unit_val = result["unit"]
            alert_warn = "\n**Catatan:** Stok sudah di bawah batas minimum, sebaiknya segera restock." if result["is_low"] else ""
            state["final_response"] = (
                f"**Info Stok{scope_suffix}:**\n"
                f"Produk: **{result['name']}**\n"
                f"Sisa stok: **{stock_val:g} {unit_val}**\n"
                f"Batas minimum: {min_val:g} {unit_val}{alert_warn}"
            )
        elif result.get("status") == "success_multi":
            prefix = f"Cabang: **{branch_name}**\n" if branch_name else ""
            state["final_response"] = f"{prefix}{result['message']}"
        else:
            state["final_response"] = result.get("message", "Produknya belum ketemu di daftar inventori.")

    elif intent == "inventory_stock_in":
        result = await add_stock_tool(session, tenant_id, user_id, product_name, quantity, unit, branch_id=branch_id)
        state["agent_result"] = result
        if result.get("status") == "success":
            state["final_response"] = (
                f"Stok **{result['product_name']}**{scope_suffix} sudah ditambah **+{result['added_quantity']:g} {result['unit']}**.\n"
                f"Total stok sekarang: **{result['new_stock']:g} {result['unit']}**"
            )
        else:
            state["final_response"] = result.get("message", "Belum bisa menambah stoknya, coba cek lagi nama produknya ya.")

    elif intent == "inventory_stock_out":
        result = await reduce_stock_tool(session, tenant_id, user_id, product_name, quantity, unit, branch_id=branch_id)
        state["agent_result"] = result
        if result.get("status") == "success":
            state["final_response"] = (
                f"Stok **{result['product_name']}**{scope_suffix} sudah dikurangi **-{result['reduced_quantity']:g} {result['unit']}**.\n"
                f"Sisa stok sekarang: **{result['remaining_stock']:g} {result['unit']}**"
            )
        else:
            state["final_response"] = f"Belum bisa mengurangi stok: {result.get('message', 'stoknya kurang atau nama produk belum spesifik.')}"

    return state
