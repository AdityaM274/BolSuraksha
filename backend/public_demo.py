"""Access and usage limits for the single-instance hosted demo."""

import hashlib
import os
import re
import secrets
import sqlite3
import time
from contextvars import ContextVar

from fastapi import HTTPException
from fastapi.responses import JSONResponse

ENABLED = os.getenv("BOLSURAKSHA_PUBLIC_DEMO") == "1"
DB_PATH = "/tmp/bolsuraksha-public-demo.sqlite3"
SESSION_HOURS = 6
TURN_LIMIT = 14 if ENABLED else 30
OWNER = ContextVar("demo_owner", default="")
COOKIE = "__Host-bolsuraksha"
BUDGET = max(0, int(os.getenv("BOLSURAKSHA_DEMO_BUDGET", "360")))
BUSY = 0
WINDOW = 0
COUNTS = {}
STARTED = time.time()


def spend():
    if not ENABLED:
        return
    if time.time() >= int(os.getenv("BOLSURAKSHA_DEMO_EXPIRES_AT", str(int(STARTED + 86400)))):
        raise HTTPException(503, {"code":"demo_capacity", "message":"The public demo window has ended.", "retryable":False})
    with sqlite3.connect(DB_PATH, timeout=5) as connection:
        connection.execute("CREATE TABLE IF NOT EXISTS provider_budget (id INTEGER PRIMARY KEY, used INTEGER NOT NULL)")
        connection.execute("INSERT OR IGNORE INTO provider_budget VALUES (1, 0)")
        updated = connection.execute(
            "UPDATE provider_budget SET used=used+1 WHERE id=1 AND used<?", (BUDGET,)
        )
        if updated.rowcount != 1:
            raise HTTPException(429, {"code": "demo_capacity", "message": "The public demo has reached its provider allowance.", "retryable": False})


def reject(status, code, message):
    response = JSONResponse({"detail": message, "error": {
        "code": code, "message": message, "retryable": status in (429, 503),
    }}, status_code=status)
    response.headers["Cache-Control"] = "private, no-store"
    return response


async def protect(request, call_next):
    global BUSY, WINDOW
    path = request.url.path
    api = path.startswith("/api/")
    mutation = request.method not in ("GET", "HEAD")
    host = os.getenv("BOLSURAKSHA_PUBLIC_HOST") or os.getenv("RENDER_EXTERNAL_HOSTNAME")
    if path == "/api/health" and request.method == "GET":
        return await call_next(request)
    if not host or request.headers.get("host", "").lower() != host.lower():
        return reject(403, "host_required", "Open the official demo URL.")
    # Render terminates TLS and supplies the original scheme to its private upstream.
    https = request.url.scheme == "https" or (
        (os.getenv("RENDER") == "true" or os.getenv("BOLSURAKSHA_DEMO_TEST_PROXY") == "1")
        and request.headers.get("x-forwarded-proto") == "https"
    )
    if not https:
        return reject(403, "https_required", "Open the demo over HTTPS.")
    if api and (
        request.headers.get("sec-fetch-site") in ("same-site", "cross-site")
        or request.headers.get("origin", f"https://{host}") != f"https://{host}"
        or (mutation and request.headers.get("origin") != f"https://{host}")
    ):
        return reject(403, "same_origin_required", "Open the demo directly and retry.")
    raw_cookie = request.cookies.get(COOKIE, "")
    new_cookie = not re.fullmatch(r"[A-Za-z0-9_-]{43}", raw_cookie)
    if new_cookie:
        if api and mutation:
            return reject(403, "visitor_required", "Reload the demo before trying again.")
        raw_cookie = secrets.token_urlsafe(32)
    owner = hashlib.sha256(raw_cookie.encode()).hexdigest()
    # Finalization and report retrieval remain available without a paid provider.
    needs_provider = path.startswith("/api/speech/") or path == "/api/conversations"
    if api and needs_provider:
        expires = int(os.getenv("BOLSURAKSHA_DEMO_EXPIRES_AT", str(int(STARTED + 86400))))
        if time.time() >= expires or not os.getenv("SARVAM_API_KEY", "").strip():
            return reject(503, "demo_unavailable", "The public demo is currently unavailable.")
    if mutation and api:
        allowed = (
            (request.method == "POST" and path in (
                "/api/conversations", "/api/speech/transcribe", "/api/speech/synthesize"))
            or (request.method == "POST" and re.fullmatch(r"/api/conversations/[0-9a-f-]+/turns", path))
            or (request.method == "POST" and re.fullmatch(r"/api/sessions/[0-9a-f-]+/reviews", path))
            or (request.method == "DELETE" and re.fullmatch(r"/api/sessions/[0-9a-f-]+", path))
        )
        if not allowed:
            return reject(403, "demo_route", "This action is available only in the local app.")
        limit = 2 * 1024 * 1024 if path.endswith("/transcribe") else 16 * 1024
        length = request.headers.get("content-length", "0")
        if not length.isascii() or not length.isdecimal() or len(length) > 8 or int(length) > limit:
            return reject(413, "upload_limit", "The demo request is too large.")
        if request.headers.get("transfer-encoding"):
            return reject(411, "length_required", "Retry with a fixed-length request.")
    if api:
        minute = int(time.monotonic() // 60)
        if minute != WINDOW:
            COUNTS.clear()
            WINDOW = minute
        global_count = COUNTS.get("", 0)
        count = COUNTS.get(owner, 0)
        if global_count >= 120 or count >= 35 or BUSY >= 5:
            return reject(429, "demo_rate_limit", "The demo is busy. Please retry in a minute.")
        COUNTS[""] = global_count + 1
        COUNTS[owner] = count + 1
        BUSY += 1
    token = OWNER.set(owner)
    try:
        response = await call_next(request)
    finally:
        OWNER.reset(token)
        if api:
            BUSY -= 1
    if new_cookie and (path == "/" or path == "/api/capabilities"):
        response.set_cookie(COOKIE, raw_cookie, max_age=SESSION_HOURS * 3600,
                            secure=True, httponly=True, samesite="strict")
    if api or path == "/":
        response.headers["Cache-Control"] = "private, no-store"
    response.headers["Permissions-Policy"] = "microphone=(self)"
    return response
