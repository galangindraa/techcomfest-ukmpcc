from typing import Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from app.agents.state import MITRAState
from app.agents.tools.supplier_tools import approve_po_tool, create_po_draft_tool, reject_po_tool


async def supplier_agent_node(state: MITRAState, session: AsyncSession) -> MITRAState:
    """Supplier agent node: draft purchase orders and approval handling."""
    intent = state.get("intent", "")
    entities = state.get("extracted_entities", {})
    tenant_id = state["tenant_id"]
    branch_id = state.get("branch_id")
    branch_name = state.get("branch_name")
    branch_line = f"\nCabang: **{branch_name}**" if branch_name else ""
    user_id = state["user_id"]

    state["agent_name"] = "supplier_agent"

    if intent == "procurement_inquiry":
        product_name = entities.get("product_name")
        quantity = entities.get("quantity", 10.0)
        result = await create_po_draft_tool(
            session,
            tenant_id,
            user_id,
            product_name,
            quantity,
            branch_id=branch_id,
            branch_name=branch_name,
        )
        state["agent_result"] = result

        if result.get("status") == "success":
            state["requires_approval"] = True
            state["approval_type"] = "purchase_order"
            state["approval_reference_id"] = result["purchase_order_id"]

            tot_fmt = f"Rp{int(result['total_amount']):,}".replace(",", ".")
            state["final_response"] = (
                f"**Draft Purchase Order Siap Dicek:**\n"
                f"No. PO: `{result['order_number']}`{branch_line}\n"
                f"Supplier: **{result['supplier_name']}**\n"
                f"Item: **{result['product_name']}** ({float(result['quantity']):g} {result['unit']})\n"
                f"Estimasi Total: **{tot_fmt}**\n\n"
                f"**Catatan:** Pesanan ini belum dikirim ke supplier. "
                f"Ketik `Setujui` kalau sudah cocok, atau `Batal` untuk membatalkan."
            )
        else:
            state["final_response"] = f"{result.get('message', 'Belum bisa membuat draft Purchase Order saat ini.')}"

    elif intent == "approval_confirm":
        user_role = str(state.get("user_role") or "STAFF").upper()
        if user_role not in ("OWNER", "ADMIN", "MANAGER"):
            state["requires_approval"] = False
            state["agent_result"] = {"status": "forbidden", "role": user_role}
            state["final_response"] = (
                "Maaf, hanya Owner, Admin, atau Manager yang bisa menyetujui Purchase Order."
            )
            return state
        result = await approve_po_tool(session, tenant_id, user_id)
        state["agent_result"] = result
        state["requires_approval"] = False
        state["final_response"] = result.get("message", "Siap, permintaan sudah diproses.")

    elif intent == "approval_action":
        state["requires_approval"] = True
        state["final_response"] = (
            "Butuh konfirmasi dulu ya. Ketik `Setujui` untuk menyetujui Purchase Order ini."
        )

    elif intent == "approval_reject":
        user_role = str(state.get("user_role") or "STAFF").upper()
        if user_role not in ("OWNER", "ADMIN", "MANAGER"):
            state["requires_approval"] = False
            state["agent_result"] = {"status": "forbidden", "role": user_role}
            state["final_response"] = (
                "Maaf, hanya Owner, Admin, atau Manager yang bisa membatalkan Purchase Order."
            )
            return state
        result = await reject_po_tool(session, tenant_id)
        state["agent_result"] = result
        state["requires_approval"] = False
        state["final_response"] = result.get("message", "Draft Purchase Order ke supplier sudah dibatalkan.")

    return state
