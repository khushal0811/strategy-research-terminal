"""
llm/router.py - Server-side proxy for the AI features (Groq): the universe picker and the report writer.

The Groq key lives only in the backend environment. The browser never sees it and
never calls Groq directly: it sends the user's Supabase access token to this
endpoint, which checks it, applies a per-user rate limit, and forwards the request.

Routes:
    GET  /api/llm/status   whether the server has a key configured (no auth needed)
    POST /api/llm/chat     chat completion (sign-in required)

Environment:
    GROQ_API_KEY         Groq key used for every signed-in user
    GROQ_MODEL           model id (default openai/gpt-oss-120b). Groq retires models
                         from time to time; list yours with
                         curl https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY"
    LLM_RATE_LIMIT       requests allowed per user per window (default 20)
    LLM_RATE_WINDOW_S    window length in seconds (default 60)
"""

import os
import time
from collections import defaultdict, deque
from typing import Deque, Dict, List, Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth.utils import get_current_user
from db.models import User

router = APIRouter(prefix="/llm", tags=["llm"])

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")
RATE_LIMIT = int(os.environ.get("LLM_RATE_LIMIT", "20"))
RATE_WINDOW_S = int(os.environ.get("LLM_RATE_WINDOW_S", "60"))

MAX_MESSAGES = 20
MAX_CHARS = 30_000  # per message / system prompt


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=MAX_CHARS)


class ChatRequest(BaseModel):
    messages: List[ChatMessage] = Field(min_length=1, max_length=MAX_MESSAGES)
    system_prompt: Optional[str] = Field(default=None, max_length=MAX_CHARS)
    json_mode: bool = True
    # Optional bring-your-own key. Used for this request only and never stored.
    user_api_key: Optional[str] = Field(default=None, max_length=200)


class ChatResponse(BaseModel):
    content: str


# In-memory sliding window per user. Fine for a single instance; use Redis if the
# backend is ever scaled horizontally.
_calls: Dict[str, Deque[float]] = defaultdict(deque)


def _check_rate_limit(user_id: str) -> None:
    now = time.monotonic()
    window = _calls[user_id]
    while window and now - window[0] > RATE_WINDOW_S:
        window.popleft()
    if len(window) >= RATE_LIMIT:
        retry = max(1, int(RATE_WINDOW_S - (now - window[0])))
        raise HTTPException(
            status_code=429,
            detail=f"Too many AI requests. Try again in {retry}s.",
            headers={"Retry-After": str(retry)},
        )
    window.append(now)


@router.get("/status")
async def status():
    return {"hasKey": bool(os.environ.get("GROQ_API_KEY")), "model": GROQ_MODEL}


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, user: User = Depends(get_current_user)):
    api_key = os.environ.get("GROQ_API_KEY") or req.user_api_key
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="The AI features are not configured: GROQ_API_KEY is not set on the server. "
                   "You can also enter your own Groq key in the LLM settings.",
        )

    _check_rate_limit(str(user.id))

    messages = []
    if req.system_prompt:
        messages.append({"role": "system", "content": req.system_prompt})
    messages.extend(m.model_dump() for m in req.messages)

    body: dict = {"model": GROQ_MODEL, "messages": messages, "temperature": 0}
    if req.json_mode:
        body["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                json=body,
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Could not reach Groq: {exc}")

    if resp.status_code != 200:
        message = "Groq request failed."
        try:
            message = resp.json().get("error", {}).get("message", message)
        except Exception:
            pass
        # Pass 4xx through (bad key, bad request); report upstream 5xx as a gateway error.
        raise HTTPException(
            status_code=resp.status_code if resp.status_code < 500 else 502,
            detail=message,
        )

    content = (resp.json().get("choices") or [{}])[0].get("message", {}).get("content")
    if not content:
        raise HTTPException(status_code=502, detail="Groq returned an empty response.")
    return ChatResponse(content=content)
