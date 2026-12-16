from pydantic import BaseModel
from typing import Optional
import uuid


class UserResponse(BaseModel):
    id: uuid.UUID
    email: Optional[str] = None
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    provider: Optional[str] = None
    commission_model: str
    commission_value: float
    slippage_bps: float

    class Config:
        from_attributes = True


class UpdateCostsRequest(BaseModel):
    commission_model: str   # "flat" | "per_share" | "percentage"
    commission_value: float
    slippage_bps: float
