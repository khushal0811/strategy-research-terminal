from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import User
from auth.schemas import UserResponse, UpdateCostsRequest
from auth.utils import get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])

# Sign-up and sign-in happen in the browser through Supabase (Google and GitHub).
# This router only serves the app's own user data.


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/costs", response_model=UserResponse)
async def update_costs(
    req: UpdateCostsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update transaction cost settings for the authenticated user."""
    valid_models = {"flat", "per_share", "percentage"}
    if req.commission_model not in valid_models:
        raise HTTPException(400, f"commission_model must be one of {valid_models}")
    if req.commission_value < 0:
        raise HTTPException(400, "commission_value must be >= 0")
    if req.slippage_bps < 0:
        raise HTTPException(400, "slippage_bps must be >= 0")

    current_user.commission_model = req.commission_model
    current_user.commission_value = req.commission_value
    current_user.slippage_bps     = req.slippage_bps
    db.add(current_user)
    await db.commit()
    await db.refresh(current_user)
    return current_user
