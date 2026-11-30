"""Verify the local request boundary with a disposable test session."""
import json
import os
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = os.environ.get("BOLSURAKSHA_URL", "http://127.0.0.1:3000")


def req(path, status=200, *, headers=None, body=None, method=None):
    headers = dict(headers or {})
    if body is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(body).encode()
    try:
        reply = urlopen(Request(BASE + path, headers=headers, data=body, method=method), timeout=15)
    except HTTPError as exc:
        reply = exc
    with reply:
        assert reply.status == status, (path, reply.status)
        if path.startswith("/api/"):
            assert "no-store" in reply.headers["cache-control"]
        content = reply.read()
        return json.loads(content) if content else None


setup = {"worker_alias":"W777","consent":True,"idempotency_key":str(uuid4())}
req("/api/health")
req("/api/sessions", 403, headers={"Host":"untrusted.example"})
req("/api/sessions", 403, headers={"Origin":"https://untrusted.example"}, body=setup)
req("/api/speech/transcribe", 403, headers={"Origin":"null"}, body={})
req("/api/sessions", 403, headers={"Sec-Fetch-Site":"cross-site"})
req("/api/sessions", 403, headers={"Origin":BASE.replace("127.0.0.1","localhost")}, body=setup)
record = req("/api/sessions",201,headers={"Origin":BASE,"Sec-Fetch-Site":"same-origin"},body=setup)
path = "/api/sessions/" + record["id"]
try:
    req(path,403,headers={"Origin":"https://untrusted.example"},method="DELETE")
    assert req(path)["id"] == record["id"]
finally:
    req(path,204,headers={"Origin":BASE},method="DELETE")
print("PASS foreign hosts and browser origins denied, local reads/mutations work, API responses are no-store")
