from base64 import urlsafe_b64encode
from hashlib import sha256
from urllib.parse import parse_qs, urlsplit

import httpx
from sqlalchemy.orm import sessionmaker

from app.api.routes import github_auth
from app.config import Settings
from test_persistence import client_for, test_database as test_database

ORIGIN = "http://localhost:3100"
CALLBACK = "http://testserver/api/v1/auth/github/callback"
START = "/api/v1/auth/github/start"
RETURN = "/api/v1/auth/github/callback"


def test_github_state_is_bound_to_browser_and_callback_creates_a_session(test_database, monkeypatch):
    monkeypatch.setattr(github_auth, "get_settings", lambda: Settings(
        _env_file=None, cors_origins=[ORIGIN], github_client_id="test-client",
        github_client_secret="test-secret", github_callback_url=CALLBACK,
    ))
    factory = sessionmaker(bind=test_database, expire_on_commit=False)
    monkeypatch.setattr(github_auth, "get_session_factory", lambda: factory)
    client = client_for(test_database, authenticated=False)
    assert client.get(START, params={"origin": "https://foreign.example"}).status_code == 403

    profile = {"id": 12345, "login": "astra-tester"}
    email = {"email": "github@example.com", "verified": True, "primary": True}
    calls = []
    challenge = ""

    def handle(request):
        calls.append(request.url.path)
        if request.url.host == "github.com":
            data = parse_qs(request.content.decode())
            verifier = data["code_verifier"][0]
            assert urlsafe_b64encode(sha256(verifier.encode()).digest()).decode().rstrip("=") == challenge
            assert data["redirect_uri"] == [CALLBACK]
            return httpx.Response(200, json={"access_token": "fixture-token"})
        assert request.headers["Authorization"] == "Bearer fixture-token"
        return httpx.Response(200, json=[email] if request.url.path.endswith("/emails") else profile)

    httpx_client = httpx.Client
    monkeypatch.setattr(github_auth.httpx, "Client", lambda **kwargs: httpx_client(
        **kwargs, transport=httpx.MockTransport(handle),
    ))

    def start(destination="/?chat=guest-chat"):
        nonlocal challenge
        response = client.get(START, params={"origin": ORIGIN, "next": destination, "page": "register"}, follow_redirects=False)
        assert "HttpOnly" in response.headers["set-cookie"]
        fields = parse_qs(urlsplit(response.headers["location"]).query)
        assert fields["scope"] == ["user:email"]
        assert fields["code_challenge_method"] == ["S256"]
        challenge = fields["code_challenge"][0]
        return fields["state"][0]

    start()
    rejected = client.get(RETURN, params={"code": "code", "state": "invalid"}, follow_redirects=False)
    assert "github_error=expired" in rejected.headers["location"]
    assert calls == []
    state = start()
    result = client.get(RETURN, params={"code": "code", "state": state}, follow_redirects=False)
    assert result.headers["location"] == f"{ORIGIN}/?chat=guest-chat&github=success"
    original = client.get("/api/v1/auth/me").json()["user"]
    assert original["email"] == "github@example.com"

    profile["login"] = "renamed-github-user"
    email["email"] = "new-address@example.com"
    result = client.get(RETURN, params={"code": "another", "state": start("//untrusted.example")}, follow_redirects=False)
    assert result.headers["location"] == f"{ORIGIN}/?github=success"
    assert client.get("/api/v1/auth/me").json()["user"]["id"] == original["id"]

    client.cookies.clear()
    profile["id"] = 54321
    email["email"] = original["email"]
    result = client.get(RETURN, params={"code": "collision", "state": start()}, follow_redirects=False)
    assert "github_error=existing" in result.headers["location"]
    assert client.get("/api/v1/auth/me").status_code == 401

    email["verified"] = False
    result = client.get(RETURN, params={"code": "unverified", "state": start("/simulator?project=clinic")}, follow_redirects=False)
    query = parse_qs(urlsplit(result.headers["location"]).query)
    assert query["github_error"] == ["email"]
    assert query["next"] == ["/dashboard?project=clinic&view=projects"]
    assert client.get("/api/v1/auth/me").status_code == 401


def test_github_missing_credentials_returns_to_email_form(monkeypatch):
    monkeypatch.setattr(github_auth, "get_settings", lambda: Settings(_env_file=None, cors_origins=[ORIGIN]))
    from fastapi.testclient import TestClient
    from app.main import create_app

    response = TestClient(create_app()).get(START, params={"origin": ORIGIN}, follow_redirects=False)
    assert response.headers["location"] == f"{ORIGIN}/login?next=%2F&github_error=unavailable"
