"""Authorization-code sign-in using GitHub and Astra's existing session cookie."""

from base64 import urlsafe_b64encode, urlsafe_b64decode
from hashlib import sha256
from hmac import compare_digest, digest
from secrets import token_urlsafe
from time import time
from urllib.parse import parse_qsl, urlencode, urlsplit
from typing import Literal

import httpx
from fastapi import APIRouter, Query, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.api.auth import throttle
from app.api.routes.auth import open_session
from app.api.simulation_validation import ApiProblem
from app.config import Settings, get_settings
from app.database.session import get_session_factory
from app.models import User

router = APIRouter(prefix="/api/v1/auth/github", tags=["authentication"])
FLOW_AGE = 600
AUTH_PATH = "/login/oauth/"
email_type = TypeAdapter(EmailStr)


class Flow(BaseModel):
    state: str
    verifier: str
    origin: str
    destination: str
    page: Literal["login", "register"]
    expires: float


def configured(settings: Settings) -> bool:
    return bool(settings.github_client_id and settings.github_client_secret
                and settings.github_client_secret.get_secret_value() and settings.github_callback_url)


def cookie_name(settings: Settings) -> str:
    return "__Host-astra_github" if settings.cookie_secure else "astra_github"


def signature(payload: str, settings: Settings) -> str:
    return digest(settings.github_client_secret.get_secret_value().encode(), payload.encode(), "sha256").hex()


def read_flow(request: Request, settings: Settings) -> Flow | None:
    payload, _, mac = request.cookies.get(cookie_name(settings), "").partition(".")
    if not configured(settings) or not compare_digest(mac.encode(), signature(payload, settings).encode()):
        return None
    try:
        flow = Flow.model_validate_json(urlsafe_b64decode(payload))
    except (ValueError, ValidationError):
        return None
    return flow if flow.expires > time() and flow.origin in settings.cors_origins else None


def return_path(value: str) -> str:
    if not value.startswith("/") or value.startswith("//") or "\\" in value:
        return "/"
    url = urlsplit(value)
    if url.path not in {"/", "/dashboard", "/projects", "/simulator", "/settings"}:
        return "/"
    params = {key: val for key, val in parse_qsl(url.query) if key in {"chat", "view", "project"}}
    path = url.path
    if path == "/settings":
        raw_next = dict(parse_qsl(url.query)).get("next", "")
        if raw_next.split("?", 1)[0] in {"/", "/dashboard"}:
            params["next"] = return_path(raw_next)
    if path in {"/projects", "/simulator"}:
        path = "/dashboard"
        params["view"] = "projects"
    query = urlencode(params)
    return path + (f"?{query}" if query else "")


def redirect(url: str) -> RedirectResponse:
    return RedirectResponse(url, status_code=303, headers={
        "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    })


def auth_error(origin: str, page: str, destination: str, error: str) -> RedirectResponse:
    return redirect(f"{origin}/{page}?{urlencode({'next': destination, 'github_error': error})}")


@router.get("/start")
def start(request: Request, origin: str = Query(max_length=255),
          next: str = Query("/", max_length=1024), page: Literal["login", "register"] = "login"):
    settings = get_settings()
    if origin not in settings.cors_origins:
        raise ApiProblem("forbidden", "Request origin is not allowed", [], 403)
    destination = return_path(next)
    if not configured(settings):
        return auth_error(origin, page, destination, "unavailable")

    throttle(request, scope="github", limit=15,
             message="Too many GitHub sign-in attempts. Try again in a minute.")
    flow = Flow(state=token_urlsafe(32), verifier=token_urlsafe(48), origin=origin,
                destination=destination, page=page, expires=time() + FLOW_AGE)
    challenge = urlsafe_b64encode(sha256(flow.verifier.encode()).digest()).decode().rstrip("=")
    query = urlencode({
        "client_id": settings.github_client_id, "redirect_uri": settings.github_callback_url,
        "scope": "user:email", "state": flow.state, "code_challenge": challenge,
        "code_challenge_method": "S256",
    })
    response = redirect(f"https://github.com{AUTH_PATH}authorize?{query}")
    payload = urlsafe_b64encode(flow.model_dump_json().encode()).decode()
    response.set_cookie(cookie_name(settings), f"{payload}.{signature(payload, settings)}",
                        max_age=FLOW_AGE, httponly=True, secure=settings.cookie_secure,
                        samesite="lax", path="/")
    return response


def github_identity(code: str, verifier: str, settings: Settings) -> tuple[str, str, str | None]:
    with httpx.Client(timeout=10.0, headers={"Accept": "application/json"}) as client:
        token_response = client.post(f"https://github.com{AUTH_PATH}access_token", data={
            "client_id": settings.github_client_id,
            "client_secret": settings.github_client_secret.get_secret_value(),
            "redirect_uri": settings.github_callback_url, "code": code, "code_verifier": verifier,
        })
        token_response.raise_for_status()
        token = token_response.json()["access_token"]
        client.headers.update({"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
        profile_response = client.get("https://api.github.com/user")
        profile_response.raise_for_status()
        profile = profile_response.json()
        github_id = profile["id"]
        if type(github_id) is not int or not 0 < github_id < 10**32:
            raise ValueError("Invalid GitHub identity")
        name = profile.get("name") or profile["login"]
        emails_response = client.get("https://api.github.com/user/emails")
        emails_response.raise_for_status()
        email = next((item["email"] for item in emails_response.json()
                      if item.get("primary") is True and item.get("verified") is True), None)
        return str(github_id), name[:200], email_type.validate_python(email).lower() if email else None


@router.get("/callback")
def callback(request: Request, code: str = Query("", max_length=512),
             state: str = Query("", max_length=128), error: str = Query("", max_length=128)):
    settings = get_settings()
    flow = read_flow(request, settings)
    if not flow:
        if settings.cors_origins:
            return auth_error(settings.cors_origins[0], "login", "/", "expired")
        raise ApiProblem("unauthorized", "Start GitHub sign-in again.", [], 401)

    outcome = "expired"
    if compare_digest(flow.state.encode(), state.encode()):
        if error == "access_denied":
            outcome = "cancelled"
        elif code and not error:
            try:
                github_id, name, email = github_identity(code, flow.verifier, settings)
            except (httpx.HTTPError, KeyError, TypeError, ValueError, AttributeError):
                outcome = "failed"
            else:
                with get_session_factory()() as db:
                    lookup = select(User).where(User.github_id == github_id)
                    user = db.scalar(lookup)
                    if user is None and email:
                        user = db.scalars(
                            insert(User).values(github_id=github_id, email=email, display_name=name)
                            .on_conflict_do_nothing().returning(User)
                        ).first() or db.scalar(lookup)
                    if user is not None:
                        separator = "&" if "?" in flow.destination else "?"
                        response = redirect(f"{flow.origin}{flow.destination}{separator}github=success")
                        open_session(db, user, request, response)
                        response.delete_cookie(cookie_name(settings), path="/", secure=settings.cookie_secure,
                                               httponly=True, samesite="lax")
                        return response
                    outcome = "existing" if email else "email"

    response = auth_error(flow.origin, flow.page, flow.destination, outcome)
    response.delete_cookie(cookie_name(settings), path="/", secure=settings.cookie_secure,
                           httponly=True, samesite="lax")
    return response
