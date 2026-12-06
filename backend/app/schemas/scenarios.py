"""Scenario metadata wraps the existing canonical model, never a competing graph."""
from typing import Annotated, Any
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from app.schemas.projects import RunRead, UtcTimestamp
from app.schemas.drafts import SimulationDraft

ScenarioName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ScenarioCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: ScenarioName
    model: dict[str, Any]


class ScenarioUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: ScenarioName | None = None
    model: dict[str, Any] | None = None
    expected_version: int | None = Field(default=None, ge=1)


class ScenarioDuplicate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: ScenarioName


class ScenarioRead(BaseModel):
    id: UUID
    project_id: UUID
    name: str
    model_version: int
    model: SimulationDraft
    latest_run: RunRead | None
    created_at: UtcTimestamp
    updated_at: UtcTimestamp


class ComparisonRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    baseline_id: UUID
    scenario_id: UUID


class MetricDifference(BaseModel):
    key: str
    label: str
    unit: str
    baseline: float | None
    scenario: float | None
    absolute_difference: float | None
    percentage_difference: float | None


class ScenarioComparison(BaseModel):
    baseline: ScenarioRead
    scenario: ScenarioRead
    duration: float
    seed: int
    metrics: list[MetricDifference]
