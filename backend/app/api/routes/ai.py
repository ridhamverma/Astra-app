import json

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.ai.chat import ChatRequest, chat_events
from app.ai.explanation import ExplainRequest, ExplanationResponse, explain_results
from app.api.routes.projects import get_run
from app.database.session import get_db
from app.models import SimulationModelVersion, User
from app.api.auth import check_origin, get_current_user, throttle
from app.schemas.simulation import SimulationModel


from app.ai.generation import GenerateRequest, GeneratedDraft, generate_simulation_model
from app.ai.provider import ModelProvider, get_model_provider
from app.api.simulation_validation import ApiProblem

router = APIRouter(prefix="/api/v1/ai", tags=["AI assistance"])

guest_router = APIRouter(prefix="/api/v1/ai", tags=["AI assistance"])


def stream_reply(body: ChatRequest, provider: ModelProvider) -> StreamingResponse:
    if body.messages[-1].role != "user":
        raise ApiProblem("unsupported_input", "A conversation must end with a user message.", [], 400)

    async def lines():
        async for event in chat_events(body, provider):
            yield json.dumps(event, ensure_ascii=False) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"X-Accel-Buffering": "no"})


@router.post("/chat")
async def chat(body: ChatRequest, provider: ModelProvider = Depends(get_model_provider)) -> StreamingResponse:
    return stream_reply(body, provider)


def check_guest_request(request: Request, body: ChatRequest) -> ChatRequest:
    check_origin(request)
    if len(body.messages) != 1 or body.messages[0].role != "user" or body.model is not None:
        raise ApiProblem("unauthorized", "Sign in to continue the conversation.", [], 401)
    throttle(request, scope="guest_chat", limit=5,
             message="Too many guest requests. Try again in a minute.")
    return body


@guest_router.post("/chat/guest")
async def guest_chat(
    body: ChatRequest = Depends(check_guest_request),
    provider: ModelProvider = Depends(get_model_provider),
) -> StreamingResponse:
    return stream_reply(body, provider)


@router.post("/generate-model", response_model=GeneratedDraft)
async def generate_model(body: GenerateRequest, provider: ModelProvider = Depends(get_model_provider)) -> GeneratedDraft:
    if len(body.prompt.strip()) < 10:
        raise ApiProblem("unsupported_input", "Describe your operational system in at least 10 characters", [], 400)
    return await generate_simulation_model(body.prompt.strip(), provider)



def authorized_explanation_sources(body: ExplainRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Authorize every run before provider setup or disclosure of any measured facts.
    run = get_run(body.run_id, db, user)
    baseline = get_run(body.baseline_run_id, db, user) if body.baseline_run_id else None
    version = db.scalars(select(SimulationModelVersion).where(
        SimulationModelVersion.project_id == run.project_id,
        SimulationModelVersion.version == run.model_version,
    )).one()
    return run, SimulationModel.model_validate(version.graph), baseline


@router.post("/explain-results", response_model=ExplanationResponse)
async def explain_saved_results(sources=Depends(authorized_explanation_sources), provider: ModelProvider = Depends(get_model_provider)) -> ExplanationResponse:
    run, model, baseline = sources
    return await explain_results(run, model, provider, baseline)
