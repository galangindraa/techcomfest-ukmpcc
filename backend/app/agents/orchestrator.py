from pydantic import BaseModel, Field
from typing import Any, Dict, Optional
from app.agents.state import MITRAState
from app.agents.prompts.orchestrator import ORCHESTRATOR_SYSTEM_PROMPT
from app.integrations.gemini.client import GeminiClient


class IntentExtractionResult(BaseModel):
    intent: str = Field(..., description="finance_expense, finance_income, inventory_inquiry, inventory_stock_in, inventory_stock_out, reporting_summary, fraud_audit, procurement_inquiry, approval_confirm, approval_reject, general_chat")
    confidence: float = Field(0.9, ge=0.0, le=1.0)
    product_name: Optional[str] = Field(None)
    amount: Optional[float] = Field(None)
    quantity: Optional[float] = Field(None)
    unit: Optional[str] = Field(None)
    category: Optional[str] = Field(None)
    notes: Optional[str] = Field(None)


FRAUD_KEYWORDS = (
    "fraud",
    "curang",
    "kecurangan",
    "anomali",
    "kebocoran",
    "bocor",
    "mark-up",
    "markup",
    "nota ganda",
    "nota duplikat",
    "audit kasir",
    "audit stok",
    "skimming",
    "void fiktif",
    "mencurigakan",
)


async def orchestrator_node(state: MITRAState) -> MITRAState:
    """
    Orchestrator node:
    Classifies user natural language intent and extracts core entities.
    """
    user_msg = state.get("user_message", "")
    lower_msg = user_msg.lower()

    # Fast deterministic routing for fraud & anomaly audit queries
    if any(kw in lower_msg for kw in FRAUD_KEYWORDS):
        state["intent"] = "fraud_audit"
        state["extracted_entities"] = {"intent": "fraud_audit", "confidence": 0.99}
        state["agent_name"] = "orchestrator"
        return state

    client = GeminiClient()

    # Extract intent and entities
    res: IntentExtractionResult = await client.generate_structured(
        prompt=user_msg,
        schema=IntentExtractionResult,
        system_instruction=ORCHESTRATOR_SYSTEM_PROMPT,
    )

    state["intent"] = res.intent
    state["extracted_entities"] = res.model_dump(exclude_none=True)
    state["agent_name"] = "orchestrator"
    return state
