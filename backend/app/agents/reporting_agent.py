from typing import Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from app.agents.state import MITRAState
from app.agents.tools.reporting_tools import get_report_tool


def _format_qty(value: Any) -> str:
    """Formats Decimal/float quantity cleanly without misleading 3-decimal trailing zeros (e.g. 10.000 -> 10)."""
    try:
        num = float(value)
    except (TypeError, ValueError):
        return str(value)
    if num.is_integer():
        return f"{int(num):,}".replace(",", ".")
    return f"{num:g}".replace(".", ",")


async def reporting_agent_node(state: MITRAState, session: AsyncSession) -> MITRAState:
    """Reporting agent node: compiles natural language financial & performance reports."""
    user_msg = state.get("user_message", "").lower()
    tenant_id = state["tenant_id"]
    branch_id = state.get("branch_id")
    branch_name = state.get("branch_name")
    scope_suffix = f" - {branch_name}" if branch_name else ""

    if "hari ini" in user_msg or "harian" in user_msg:
        period_type = "daily"
    elif "bulan ini" in user_msg or "bulanan" in user_msg:
        period_type = "monthly"
    else:
        period_type = "weekly"

    result = await get_report_tool(session, tenant_id, period_type, branch_id=branch_id)
    state["agent_result"] = result
    state["agent_name"] = "reporting_agent"

    is_top_product_query = any(
        w in user_msg
        for w in ["paling banyak terjual", "terbanyak terjual", "paling laku", "menu apa", "produk apa", "terlaris", "paling laris"]
    )
    if is_top_product_query:
        top_prods = result.get("top_products", [])
        if top_prods:
            lines = [f"**Menu Paling Laris ({result['period_label']}{scope_suffix}):**\n"]
            for idx, p in enumerate(top_prods[:5], 1):
                lines.append(f"{idx}. **{p['product_name']}**: terjual **{_format_qty(p['quantity_sold'])} {p['unit']}**")
            state["final_response"] = "\n".join(lines)
            return state
        else:
            state["final_response"] = f"Belum ada catatan penjualan menu untuk {result['period_label']}{scope_suffix}."
            return state

    income_fmt = f"Rp{int(result['total_income']):,}".replace(",", ".")
    expense_fmt = f"Rp{int(result['total_expense']):,}".replace(",", ".")
    diff_fmt = f"Rp{int(result['net_difference']):,}".replace(",", ".")

    top_str = ""
    if result.get("top_products"):
        top_str = "\n\n**Produk Terlaris:**\n"
        for idx, p in enumerate(result["top_products"][:3], 1):
            top_str += f"{idx}. {p['product_name']} ({_format_qty(p['quantity_sold'])} {p['unit']})\n"

    state["final_response"] = (
        f"**{result['period_label']}{scope_suffix}**\n\n"
        f"- Total Pemasukan: **{income_fmt}** ({result['income_count']} transaksi)\n"
        f"- Total Pengeluaran: **{expense_fmt}** ({result['expense_count']} transaksi)\n"
        f"- Selisih Bersih: **{diff_fmt}**{top_str}"
    )
    return state
