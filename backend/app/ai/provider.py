"""Gemini transport for structured generation and streamed conversation."""
import json
import re
from collections.abc import AsyncIterator
from typing import Protocol

import httpx

from app.api.simulation_validation import ApiProblem
from app.config import get_settings


class ModelProvider(Protocol):
    async def generate(self, instructions: str, prompt: str, schema: dict, feedback: str) -> str: ...
    def stream_answer(self, instructions: str, contents: list[dict], search: bool) -> AsyncIterator[dict]: ...


class GeminiProvider:
    def __init__(self, key: str, model: str, transport=None):
        self.key, self.model, self.transport = key, model, transport

    def _url(self, method: str) -> str:
        if not re.fullmatch(r"gemini-[a-zA-Z0-9.-]+", self.model):
            raise ApiProblem("ai_unavailable", "AI model configuration is invalid", [], 503)
        return f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:{method}"

    async def generate(self, instructions: str, prompt: str, schema: dict, feedback: str) -> str:
        body = {
            "systemInstruction": {"parts": [{"text": instructions}]},
            "contents": [{"role": "user", "parts": [{"text": json.dumps({"description": prompt, "repair_feedback": feedback})}]}],
            "generationConfig": {"responseMimeType": "application/json", "responseJsonSchema": schema, "temperature": 0.1, "maxOutputTokens": 8192},
        }
        try:
            async with httpx.AsyncClient(timeout=30, transport=self.transport) as client:
                async with client.stream("POST", self._url("generateContent"), headers={"x-goog-api-key": self.key}, json=body) as response:
                    if response.status_code != 200:
                        if response.status_code == 429:
                            raise ApiProblem("rate_limited", "Gemini’s request quota was reached. Try again later or check your project’s limits in Google AI Studio.", [], 503)
                        raise ApiProblem("ai_unavailable", "AI service is unavailable. Check backend credentials, model availability and quota; manual editing remains available.", [], 503)
                    chunks = bytearray()
                    async for chunk in response.aiter_bytes():
                        chunks.extend(chunk)
                        if len(chunks) > 250_000:
                            raise ApiProblem("invalid_ai_output", "AI response exceeded the size limit", [], 502)
            data = json.loads(chunks)
            candidate = data.get("candidates", [{}])[0]
            if candidate.get("finishReason") != "STOP":
                return "{}"  # Blocked/truncated output must pass the same bounded repair path.
            return "".join(part.get("text", "") for part in candidate.get("content", {}).get("parts", []) if not part.get("thought"))
        except (httpx.HTTPError, ValueError, IndexError, TypeError, AttributeError):
            raise ApiProblem("ai_unavailable", "AI service returned an unreadable response or timed out. Manual editing remains available.", [], 503) from None

    async def stream_answer(self, instructions: str, contents: list[dict], search: bool) -> AsyncIterator[dict]:
        body = {
            "systemInstruction": {"parts": [{"text": instructions}]},
            "contents": contents,
            "generationConfig": {"maxOutputTokens": 4096},
        }
        if search:
            body["tools"] = [{"google_search": {}}]
        finish_reason = None
        received = 0
        try:
            async with httpx.AsyncClient(timeout=35, transport=self.transport) as client:
                async with client.stream(
                    "POST", self._url("streamGenerateContent"), params={"alt": "sse"},
                    headers={"x-goog-api-key": self.key}, json=body,
                ) as response:
                    if response.status_code == 429:
                        message = (
                            "Google Search grounding reached its quota or is unavailable on this Gemini project’s plan."
                            if search else
                            "Gemini’s request quota was reached. Try again later or check your project’s limits in Google AI Studio."
                        )
                        raise ApiProblem("rate_limited", message, [], 429)
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        received += len(line)
                        if received > 250_000:
                            raise ValueError("Response too large")
                        if not line.startswith("data:"):
                            continue
                        data = json.loads(line[5:])
                        for candidate in data.get("candidates", [])[:1]:
                            finish_reason = candidate.get("finishReason") or finish_reason
                            yield candidate
            if finish_reason != "STOP":
                raise ValueError("Reply did not finish")
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            raise ApiProblem(
                "ai_unavailable",
                "Gemini could not finish the reply. Check the configured model, service availability and quota, then try again.",
                [], 503,
            ) from None


def get_model_provider() -> ModelProvider:
    settings = get_settings()
    if settings.ai_provider != "gemini" or not settings.gemini_api_key or not settings.gemini_api_key.get_secret_value():
        raise ApiProblem("ai_unavailable", "AI features need a Gemini API key configured on the backend. Manual editing and simulation remain available.", [], 503)
    return GeminiProvider(settings.gemini_api_key.get_secret_value(), settings.gemini_model)
