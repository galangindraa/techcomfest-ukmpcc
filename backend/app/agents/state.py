from typing import Any, Dict, Optional
from typing_extensions import TypedDict


class MITRAState(TypedDict):
    """Execution state passed through the LangGraph Multi-Agent pipeline."""
    tenant_id: str
    branch_id: Optional[str]
    branch_name: Optional[str]
    user_id: str
    user_role: str
    conversation_id: str
    user_message: str
    image_path: Optional[str]
    intent: str
    extracted_entities: Dict[str, Any]
    agent_name: str
    agent_result: Dict[str, Any]
    requires_approval: bool
    approval_type: Optional[str]
    approval_reference_id: Optional[str]
    final_response: str
    error: Optional[str]
