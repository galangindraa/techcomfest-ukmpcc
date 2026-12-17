from typing import Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from app.agents.state import MITRAState
from app.agents.tools.finance_tools import record_expense_tool, record_income_tool
from app.agents.tools.inventory_tools import add_stock_tool, get_stock_tool


async def finance_agent_node(state: MITRAState, session: AsyncSession) -> MITRAState:
    """Finance agent node: executes expense or income recording."""
    intent = state.get("intent", "")
    entities = state.get("extracted_entities", {})
    tenant_id = state["tenant_id"]
    branch_id = state.get("branch_id")
    branch_name = state.get("branch_name")
    branch_line = f"\nCabang: **{branch_name}**" if branch_name else ""
    user_id = state["user_id"]

    amount = float(entities.get("amount", 0.0) or 0.0)
    product_name = entities.get("product_name")
    quantity = float(entities.get("quantity", 1.0) or 1.0)
    has_explicit_quantity = entities.get("quantity") is not None
    unit = entities.get("unit", "pcs")
    category = entities.get("category", "raw_material" if product_name else "general")
    user_message = state.get("user_message", "")

    # GUARD: Do not record Rp0 transactions if the user is asking advice/question
    if amount <= 0.0:
        state["agent_name"] = "general_agent"
        state["final_response"] = (
            "Sertakan nominal uangnya ya supaya aku bisa langsung catat ke Buku Kas.\n"
            "- Contoh pengeluaran: `Beli cup 16oz 50 pcs seharga 10 ribu`\n"
            "- Contoh pemasukan: `Penjualan hari ini total 450 ribu`"
        )
        return state

    if intent == "finance_expense":
        # Do not trust a product variant inferred by the model if the user did not name it.
        purchase_words = ("beli", "membeli", "belanja", "pembelian")
        is_raw_material = str(category).casefold() in ("raw_material", "bahan_baku", "bahan baku")
        is_purchase = is_raw_material and (has_explicit_quantity or any(word in user_message.casefold() for word in purchase_words))
        product_match = None
        if is_purchase and product_name:
            product_match = await get_stock_tool(
                session, tenant_id, product_name, source_text=user_message, branch_id=branch_id
            )
        explicit_product_name = (
            product_match.get("name")
            if product_match and product_match.get("status") == "success"
            else (product_name if product_name and product_name.casefold() in user_message.casefold() else None)
        )
        result = await record_expense_tool(
            session=session,
            tenant_id=tenant_id,
            user_id=user_id,
            amount=amount,
            category=category,
            description=user_message,
            product_name=explicit_product_name or product_name,
            quantity=quantity,
            unit=unit,
            branch_id=branch_id,
        )
        state["agent_result"] = result
        state["agent_name"] = "finance_agent"
        formatted_amount = f"Rp{int(amount):,}".replace(",", ".")
        display_prod = explicit_product_name or product_name
        item_str = f" ({display_prod} {quantity:g} {unit})" if display_prod else ""
        response = (
            f"Pengeluaran sebesar **{formatted_amount}**{item_str} sudah dicatat ke Buku Kas.\n"
            f"No. Transaksi: `{result['transaction_number']}`\n"
            f"Kategori: {result['category']}{branch_line}"
        )
        if is_purchase:
            if explicit_product_name:
                stock_result = await add_stock_tool(
                    session=session,
                    tenant_id=tenant_id,
                    user_id=user_id,
                    product_name=explicit_product_name,
                    quantity=quantity,
                    unit=unit,
                    reference_id=result.get("transaction_id"),
                    movement_type="PURCHASE",
                    branch_id=branch_id,
                )
                if stock_result.get("status") == "success":
                    response += (
                        f"\nStok **{stock_result['product_name']}** bertambah **+{float(stock_result['added_quantity']):g} "
                        f"{stock_result['unit']}**, total sekarang jadi **{float(stock_result['new_stock']):g} {stock_result['unit']}**."
                    )
                else:
                    response += f"\n{stock_result.get('message', 'Stoknya belum ikut terupdate ya.')}"
            else:
                query = product_name or ("biji kopi" if "biji kopi" in user_message.casefold() else "")
                stock_match = await get_stock_tool(
                    session, tenant_id, query, source_text=user_message, branch_id=branch_id
                ) if query else {"status": "not_found"}
                if stock_match.get("status") == "ambiguous":
                    response += f"\n**Catatan Stok:** Stok belum aku tambah otomatis karena ada beberapa varian ({stock_match.get('message')}). Kamu bisa ketik misal: `Tambah stok {stock_match.get('candidates', ['produk'])[0]} {quantity:g} {unit}`."
                else:
                    response += "\n**Catatan Stok:** Nama produk belum ketemu di daftar inventori, jadi stoknya belum bertambah otomatis."
        state["final_response"] = response
    elif intent == "finance_income":
        result = await record_income_tool(
            session=session,
            tenant_id=tenant_id,
            user_id=user_id,
            amount=amount,
            description=state["user_message"],
            product_name=product_name,
            quantity=quantity,
            branch_id=branch_id,
        )
        state["agent_result"] = result
        state["agent_name"] = "finance_agent"
        formatted_amount = f"Rp{int(amount):,}".replace(",", ".")
        state["final_response"] = (
            f"Pemasukan sebesar **{formatted_amount}** sudah masuk ke Buku Kas.\n"
            f"No. Transaksi: `{result['transaction_number']}`{branch_line}"
        )

    return state
