from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class WAHAMediaPayload(BaseModel):
    url: Optional[str] = None
    mimetype: Optional[str] = None
    filename: Optional[str] = None


class WAHAMessagePayload(BaseModel):
    id: str
    from_: str = Field(..., alias="from")
    to: Optional[str] = None
    body: Optional[str] = None
    hasMedia: bool = False
    media: Optional[WAHAMediaPayload] = None
    timestamp: Optional[int] = None


class WAHAWebhookEvent(BaseModel):
    event: str  # "message", "message.any", "session.status"
    session: str = "default"
    payload: Optional[Dict[str, Any]] = None
    engine: Optional[str] = None
