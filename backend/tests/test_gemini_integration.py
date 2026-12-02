"""Gemini integration: error classification, retry/backoff policy, hedged fallback, and
continuation after a mid-stream failure (no restart, no repeated text). No network calls."""
import asyncio
import logging

import pytest

from app.config import Settings
from app.services.gemini_service import (
    GeminiAuthError,
    GeminiBadRequestError,
    GeminiModelNotFoundError,
    GeminiNetworkError,
    GeminiQuotaError,
    GeminiStreamInterruptedError,
    GeminiTextGenerator,
    GeminiTimeoutError,
    GeminiUnavailableError,
    _map_api_error,
    _map_transport_error,
    _ThinkingUnsupportedError,
    _trim_overlap,
)


class _Chunk:
    def __init__(self, text: str) -> None:
        self.text = text


def make_gen(plan, hedge=5.0, timeout=3.0, fallbacks=("fallback",)):
    """plan[model] = list of steps ("sleep", s) | ("chunk", text) | ("error", exc), or a callable
    taking the call number (1-based) and returning such a list."""
    gen = GeminiTextGenerator("dummy-key", "primary", list(fallbacks), timeout, hedge_after_seconds=hedge)
    gen._BACKOFF_BASE = 0.01
    calls: list[tuple[str, str]] = []

    async def _open_stream(model, system, prompt):
        calls.append((model, prompt))
        steps = plan[model]
        if callable(steps):
            steps = steps(sum(1 for m, _ in calls if m == model))

        async def iterate():
            for kind, value in steps:
                if kind == "sleep":
                    await asyncio.sleep(value)
                elif kind == "chunk":
                    yield _Chunk(value)
                else:
                    raise value
        return iterate()

    gen._open_stream = _open_stream
    return gen, calls


async def collect(gen, stats=None):
    return [c async for c in gen.stream("sys", "PROMPT", stats)]


# ---- error classification ---------------------------------------------------------

class _ApiErr:
    def __init__(self, code, status="", message="", details=None, headers=None):
        self.code, self.status, self.message = code, status, message
        self.details = details or {}
        self.response = type("R", (), {"headers": headers or {}})()


@pytest.mark.parametrize("code,status,message,expected", [
    (400, "INVALID_ARGUMENT", "Invalid JSON payload", GeminiBadRequestError),
    (400, "INVALID_ARGUMENT", "Thinking level MINIMAL is not supported for this model.", _ThinkingUnsupportedError),
    (400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.", GeminiAuthError),
    (401, "UNAUTHENTICATED", "", GeminiAuthError),
    (403, "PERMISSION_DENIED", "", GeminiAuthError),
    (404, "NOT_FOUND", "models/x is not found", GeminiModelNotFoundError),
    (429, "RESOURCE_EXHAUSTED", "You exceeded your current quota", GeminiQuotaError),
    (500, "INTERNAL", "", GeminiUnavailableError),
    (503, "UNAVAILABLE", "This model is currently experiencing high demand.", GeminiUnavailableError),
    (504, "DEADLINE_EXCEEDED", "", GeminiUnavailableError),
])
def test_api_errors_keep_http_status_and_message(code, status, message, expected) -> None:
    err = _map_api_error(_ApiErr(code, status, message), model="gemini-x")
    assert type(err) is expected
    assert err.http_status == code and err.api_status == status and err.model == "gemini-x"
    assert err.message == message


def test_permanent_vs_temporary() -> None:
    assert not GeminiBadRequestError().retryable and not GeminiAuthError().retryable
    assert not GeminiModelNotFoundError().retryable
    for cls in (GeminiQuotaError, GeminiUnavailableError, GeminiTimeoutError, GeminiNetworkError):
        assert cls().retryable


def test_retry_delay_parsed_from_retryinfo_and_header() -> None:
    details = {"error": {"details": [{"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "2.5s"}]}}
    assert _map_api_error(_ApiErr(429, "RESOURCE_EXHAUSTED", "q", details=details)).retry_after == 2.5
    assert _map_api_error(_ApiErr(503, "UNAVAILABLE", "x", headers={"retry-after": "3"})).retry_after == 3.0


def test_transport_errors_distinguish_timeout_from_network() -> None:
    class ReadTimeout(Exception):
        pass

    class ConnectError(Exception):
        pass

    assert isinstance(_map_transport_error(ReadTimeout("t")), GeminiTimeoutError)
    assert isinstance(_map_transport_error(ConnectError("refused")), GeminiNetworkError)


def test_api_key_never_appears_in_error_messages() -> None:
    key = "AIza" + "x" * 35
    err = _map_api_error(_ApiErr(400, "INVALID_ARGUMENT", f"API key {key} not valid"))
    assert key not in err.message and "[redacted]" in err.message


# ---- retry / fallback policy ------------------------------------------------------

@pytest.mark.asyncio
async def test_temporary_503_is_retried_with_backoff_then_succeeds() -> None:
    gen, calls = make_gen({
        "primary": lambda n: [("error", GeminiUnavailableError("high demand"))] if n == 1 else [("chunk", "ok")],
        "fallback": [("error", GeminiUnavailableError("high demand"))],
    })
    assert await collect(gen) == ["ok"]
    assert [m for m, _ in calls].count("primary") == 2


@pytest.mark.asyncio
async def test_retries_are_limited() -> None:
    gen, calls = make_gen({"primary": [("error", GeminiUnavailableError())], "fallback": [("error", GeminiUnavailableError())]})
    with pytest.raises(GeminiUnavailableError):
        await collect(gen)
    assert [m for m, _ in calls].count("primary") == 1 + GeminiTextGenerator._MAX_RETRIES_PER_MODEL


@pytest.mark.asyncio
async def test_long_retry_after_skips_retry_and_uses_fallback() -> None:
    gen, calls = make_gen({"primary": [("error", GeminiQuotaError("quota", retry_after=40))], "fallback": [("chunk", "ok")]})
    assert await collect(gen) == ["ok"]
    assert [m for m, _ in calls] == ["primary", "fallback"]


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [GeminiBadRequestError("bad"), GeminiModelNotFoundError("404")])
async def test_permanent_errors_are_not_retried_but_next_model_is_tried(error) -> None:
    gen, calls = make_gen({"primary": [("error", error)], "fallback": [("chunk", "ok")]})
    assert await collect(gen) == ["ok"]
    assert [m for m, _ in calls] == ["primary", "fallback"]


@pytest.mark.asyncio
async def test_invalid_key_stops_immediately_without_retry() -> None:
    gen, calls = make_gen({"primary": [("error", GeminiAuthError("API key not valid"))], "fallback": [("chunk", "x")]})
    with pytest.raises(GeminiAuthError):
        await collect(gen)
    assert [m for m, _ in calls] == ["primary"]


@pytest.mark.asyncio
async def test_thinking_level_rejection_retries_same_model_without_thinking() -> None:
    gen, calls = make_gen({"primary": lambda n: [("error", _ThinkingUnsupportedError("MINIMAL"))] if n == 1 else [("chunk", "ok")],
                           "fallback": []})
    assert await collect(gen) == ["ok"]
    assert [m for m, _ in calls] == ["primary", "primary"] and "primary" in gen._no_thinking_models


@pytest.mark.asyncio
async def test_slow_primary_is_hedged() -> None:
    gen, calls = make_gen({"primary": [("sleep", 1.0), ("chunk", "slow")], "fallback": [("chunk", "fast")]}, hedge=0.05)
    stats: dict = {}
    assert await collect(gen, stats) == ["fast"]
    assert stats["model"] == "fallback" and stats["ttft_ms"] < 900


@pytest.mark.asyncio
async def test_multiple_fallbacks_tried_in_order() -> None:
    gen, calls = make_gen({"primary": [("error", GeminiModelNotFoundError())], "fb1": [("error", GeminiModelNotFoundError())],
                           "fb2": [("chunk", "third")]}, fallbacks=("fb1", "fb2"))
    assert await collect(gen) == ["third"]
    assert [m for m, _ in calls] == ["primary", "fb1", "fb2"]


# ---- mid-stream failure: continue, never restart / duplicate ------------------------

@pytest.mark.asyncio
async def test_mid_stream_failure_is_continued_without_repeating_text() -> None:
    gen, calls = make_gen({
        "primary": [("chunk", "Higher Secondary offers "), ("error", GeminiUnavailableError("503 mid-stream"))],
        # the continuation model repeats a little of the ending: it must be trimmed
        "fallback": [("chunk", "offers the Bio Maths group.")],
    })
    stats: dict = {}
    out = await collect(gen, stats)
    assert out == ["Higher Secondary offers ", "the Bio Maths group."]
    assert "".join(out) == "Higher Secondary offers the Bio Maths group."
    assert stats["continuations"] == 1
    continuation_prompt = calls[-1][1]
    assert continuation_prompt.startswith("PROMPT") and "<answer_so_far>" in continuation_prompt
    assert "Higher Secondary offers" in continuation_prompt and "Do not repeat" in continuation_prompt


@pytest.mark.asyncio
async def test_continuation_saying_complete_adds_nothing() -> None:
    gen, _ = make_gen({"primary": [("chunk", "Done answer."), ("error", GeminiUnavailableError())],
                       "fallback": [("chunk", ".")]})
    assert "".join(await collect(gen)) == "Done answer."


@pytest.mark.asyncio
async def test_unrecoverable_mid_stream_failure_keeps_partial_and_raises_interrupted() -> None:
    gen, _ = make_gen({"primary": [("chunk", "Part one "), ("error", GeminiUnavailableError())],
                       "fallback": [("error", GeminiUnavailableError())]}, timeout=1.0)
    received = []
    with pytest.raises(GeminiStreamInterruptedError):
        async for chunk in gen.stream("sys", "PROMPT"):
            received.append(chunk)
    assert received == ["Part one "]  # what was shown stays; nothing withdrawn or repeated


def test_trim_overlap() -> None:
    assert _trim_overlap("The club meets on Friday", "on Friday in the library.") == " in the library."
    assert _trim_overlap("abc", "xyz") == "xyz"


# ---- logging & config ---------------------------------------------------------------

@pytest.mark.asyncio
async def test_failure_log_line_has_real_error_details(caplog) -> None:
    gen, _ = make_gen({"primary": [("error", GeminiUnavailableError("This model is currently experiencing high demand.",
                                                                    http_status=503, api_status="UNAVAILABLE"))],
                       "fallback": [("chunk", "ok")]})
    gen._MAX_RETRIES_PER_MODEL = 0
    with caplog.at_level(logging.WARNING, logger="app.services.gemini_service"):
        await collect(gen)
    line = next(r.getMessage() for r in caplog.records if "gemini_error" in r.getMessage())
    for part in ["model=primary", "phase=before_first_token", "http=503", "status=UNAVAILABLE",
                 "high demand", "action=next_model"]:
        assert part in line
    assert "dummy-key" not in line


def test_fallback_models_config_list_and_legacy_alias(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-b, gemini-a ,gemini-b")
    s = Settings(SECRET_KEY="x", GEMINI_MODEL="gemini-a")
    assert s.gemini_fallback_model_list == ["gemini-b"]  # trimmed, de-duplicated, primary excluded
    monkeypatch.delenv("GEMINI_FALLBACK_MODELS")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "legacy-model")
    assert Settings(SECRET_KEY="x").gemini_fallback_model_list == ["legacy-model"]


@pytest.mark.asyncio
async def test_untried_fallbacks_are_tried_before_retrying_a_failed_model() -> None:
    gen, calls = make_gen({"primary": [("error", GeminiUnavailableError("503"))],
                           "fb1": [("error", GeminiQuotaError("429", retry_after=60))],
                           "fb2": [("chunk", "answer from fb2")]}, fallbacks=("fb1", "fb2"))
    assert await collect(gen) == ["answer from fb2"]
    assert [m for m, _ in calls] == ["primary", "fb1", "fb2"]  # no primary retry before fb2
