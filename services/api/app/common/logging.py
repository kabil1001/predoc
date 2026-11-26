"""Structured JSON logs with no patient data (Constitution Article V; T014).

Only an allow-list of fields is ever emitted. Request logs carry the route *template*
(e.g. /api/p/sessions/{session_id}/consent), never bodies, query strings, names or audio.
"""

import json
import logging
import time
from collections.abc import Awaitable, Callable

from fastapi import Request, Response

ALLOWED_FIELDS = {"event", "method", "route", "status", "duration_ms", "session_status", "count", "stage"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "ts": round(record.created, 3),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage() if not getattr(record, "event", None) else record.msg,
        }
        extra = getattr(record, "fields", {}) or {}
        payload.update({k: v for k, v in extra.items() if k in ALLOWED_FIELDS})
        if record.exc_info and record.exc_info[0] is not None:
            payload["exc_type"] = record.exc_info[0].__name__  # type only: messages may echo input
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: int = logging.INFO) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    # Uvicorn's access log prints raw URLs with query strings (e.g. doctor search terms).
    logging.getLogger("uvicorn.access").disabled = True
    # httpx/httpcore log full URLs (query strings, session ids) at INFO, e.g. calls to Sarvam.
    for noisy in ("httpx", "httpcore", "httpx2", "httpcore2", "anthropic"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


log = logging.getLogger("predoc")


def log_event(event: str, **fields: object) -> None:
    log.info(event, extra={"fields": {"event": event, **fields}})


async def request_log_middleware(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    start = time.perf_counter()
    response = await call_next(request)
    route = request.scope.get("route")
    log_event(
        "http_request",
        method=request.method,
        route=getattr(route, "path", "unmatched"),
        status=response.status_code,
        duration_ms=round((time.perf_counter() - start) * 1000, 1),
    )
    return response
