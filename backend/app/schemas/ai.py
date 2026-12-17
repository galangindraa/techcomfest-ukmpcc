from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, description="User natural language message")
    conversation_id: Optional[str] = Field(None, description="Optional conversation session ID")


class AIChatResponse(BaseModel):
    response: str
    intent: str
    agent: str
    conversation_id: Optional[str] = None
    requires_approval: bool = False
    approval_type: Optional[str] = None
    approval_reference_id: Optional[str] = None
    data: Optional[Dict[str, Any]] = None


class ReceiptConfirmationResponse(BaseModel):
    status: str
    receipt_id: str
    transaction_id: str
    transaction_number: str
    total_amount: float
    message: str
