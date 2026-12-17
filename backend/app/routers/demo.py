from fastapi import APIRouter

from ..demo_data import SCENARIOS
from ..schemas import DemoScenarioList

router = APIRouter(tags=["demo"])


@router.get("/demo/scenarios", response_model=DemoScenarioList)
def scenarios() -> DemoScenarioList:
    return DemoScenarioList(items=SCENARIOS)
