from typing import Any, Dict, Optional
from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.finance_agent import finance_agent_node
from app.agents.fraud_agent import fraud_agent_node
from app.agents.inventory_agent import inventory_agent_node
from app.agents.orchestrator import orchestrator_node
from app.agents.reporting_agent import reporting_agent_node
from app.agents.state import MITRAState
from app.agents.supplier_agent import supplier_agent_node
from app.core.logging import logger


async def general_agent_node(state: MITRAState) -> MITRAState:
    """Fallback node for greetings, advice/consultation, or general questions."""
    user_msg = state.get("user_message", "").lower()
    state["agent_name"] = "general_agent"

    if any(w in user_msg for w in ["saran", "tips", "kurangi biaya", "biaya bahan", "mengurangi biaya", "efisiensi", "hemat", "strategi"]):
        state["final_response"] = (
            "**Tips Praktis Hemat Biaya Bahan Baku (HPP):**\n\n"
            "1. **Disiplin takaran resep:** Biasakan tim menimbang dosis kopi (misal 18g per shot) dan takaran susu pakai timbangan digital agar tidak kebablasan.\n"
            "2. **Terapkan sistem FIFO:** Dahulukan bahan yang masuk lebih awal, terutama susu pasteurisasi dan sirup, supaya tidak terbuang karena kedaluwarsa.\n"
            "3. **Belanja grosir untuk kebutuhan rutin:** Beli cup, sedotan, dan gula pasir per karton langsung dari distributor untuk dapat harga lebih hemat.\n"
            "4. **Catat bahan terbuang tiap shift:** Rekap cup rusak, susu basi, atau sisa espresso di tiap pergantian shift agar kebocoran biaya cepat ketahuan.\n"
            "5. **Evaluasi menu yang jarang laku:** Cek menu yang penjualannya lambat supaya modal tidak tertahan di bahan baku yang jarang terpakai."
        )
        return state

    state["final_response"] = (
        "Halo, aku MITRA AI. Mau cek stok, rekap omzet, atau catat belanja?\n\n"
        "Ini beberapa hal yang bisa aku bantu sekarang:\n"
        "- Catat pengeluaran (misal: `Beli cup 16oz 50 pcs seharga 10 ribu`)\n"
        "- Cek stok bahan (misal: `Bahan apa yang stoknya hampir habis?`)\n"
        "- Lihat laporan penjualan (misal: `Menu kopi apa yang paling banyak terjual?`)\n"
        "- Audit anomali & deteksi fraud (misal: `Ada indikasi kecurangan atau kebocoran stok minggu ini?`)\n"
        "- Tanya tips bisnis (misal: `Kasih saran buat hemat biaya bahan baku`)\n"
        "- Siapkan restock supplier (misal: `Tolong siapkan pemesanan stok ke supplier`)"
    )
    return state


def route_agent(state: MITRAState) -> str:
    """Conditional router based on Orchestrator's classified intent."""
    intent = state.get("intent", "general_chat")
    if intent in ("finance_expense", "finance_income"):
        return "finance_agent"
    elif intent in ("inventory_inquiry", "inventory_stock_in", "inventory_stock_out", "inventory_prediction"):
        return "inventory_agent"
    elif intent in ("reporting_summary",):
        return "reporting_agent"
    elif intent in ("fraud_audit",):
        return "fraud_agent"
    elif intent in ("procurement_inquiry", "approval_confirm", "approval_action", "approval_reject"):
        return "supplier_agent"
    return "general_agent"


def build_mitra_graph(session: AsyncSession):
    """Assembles and compiles the LangGraph Multi-Agent StateGraph."""
    workflow = StateGraph(MITRAState)

    # Define async node wrappers bound to the request's AsyncSession
    async def finance_node(state: MITRAState) -> MITRAState:
        return await finance_agent_node(state, session)

    async def inventory_node(state: MITRAState) -> MITRAState:
        return await inventory_agent_node(state, session)

    async def reporting_node(state: MITRAState) -> MITRAState:
        return await reporting_agent_node(state, session)

    async def fraud_node(state: MITRAState) -> MITRAState:
        return await fraud_agent_node(state, session)

    async def supplier_node(state: MITRAState) -> MITRAState:
        return await supplier_agent_node(state, session)

    # 1. Orchestrator Node
    workflow.add_node("orchestrator", orchestrator_node)

    # 2. Specialized Agent Nodes
    workflow.add_node("finance_agent", finance_node)
    workflow.add_node("inventory_agent", inventory_node)
    workflow.add_node("reporting_agent", reporting_node)
    workflow.add_node("fraud_agent", fraud_node)
    workflow.add_node("supplier_agent", supplier_node)
    workflow.add_node("general_agent", general_agent_node)

    # 3. Graph Edges & Routing
    workflow.add_edge(START, "orchestrator")
    workflow.add_conditional_edges(
        "orchestrator",
        route_agent,
        {
            "finance_agent": "finance_agent",
            "inventory_agent": "inventory_agent",
            "reporting_agent": "reporting_agent",
            "fraud_agent": "fraud_agent",
            "supplier_agent": "supplier_agent",
            "general_agent": "general_agent",
        },
    )

    workflow.add_edge("finance_agent", END)
    workflow.add_edge("inventory_agent", END)
    workflow.add_edge("reporting_agent", END)
    workflow.add_edge("fraud_agent", END)
    workflow.add_edge("supplier_agent", END)
    workflow.add_edge("general_agent", END)

    return workflow.compile()


async def run_mitra_agent(
    user_message: str,
    tenant_id: str,
    user_id: str,
    session: AsyncSession,
    conversation_id: str = "default_conv",
    image_path: Optional[str] = None,
    user_role: str = "STAFF",
    branch_id: Optional[str] = None,
    branch_name: Optional[str] = None,
) -> MITRAState:
    """Executes the LangGraph Multi-Agent pipeline for a user message."""
    initial_state: MITRAState = {
        "tenant_id": tenant_id,
        "branch_id": branch_id,
        "branch_name": branch_name,
        "user_id": user_id,
        "user_role": str(user_role or "STAFF").upper(),
        "conversation_id": conversation_id,
        "user_message": user_message,
        "image_path": image_path,
        "intent": "general_chat",
        "extracted_entities": {},
        "agent_name": "orchestrator",
        "agent_result": {},
        "requires_approval": False,
        "approval_type": None,
        "approval_reference_id": None,
        "final_response": "",
        "error": None,
    }

    graph = build_mitra_graph(session)
    result = await graph.ainvoke(initial_state)
    return result
