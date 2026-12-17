from fastapi import APIRouter

from .. import config
from ..engine import llm, model
from ..schemas import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        ok=True,
        model_loaded=model.is_loaded(),
        llm_available=llm.is_available(),
        demo_mode=config.DEMO_MODE,
    )
