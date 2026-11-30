"""Live HTTP regression test of the fictional Hindi training flow."""
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = "http://localhost:3000/api"


def request(path, method="GET", payload=None, status=200):
    body = json.dumps(payload).encode() if payload is not None else None
    req = Request(BASE + path, data=body, headers={"Content-Type": "application/json"}, method=method)
    try:
        reply = urlopen(req, timeout=10)
    except HTTPError as exc:
        reply = exc
    with reply:
        assert reply.status == status, (path, reply.status, reply.read())
        return json.load(reply) if status != 204 else None


key = str(uuid4())
setup = {"worker_alias": "W901", "consent": True, "idempotency_key": key}
module = request("/modules/mock-orientation")
assert module["demo_only"] and [item["id"] for item in module["concepts"]] == ["A", "B", "C"]
request("/sessions", "POST", {**setup, "consent": False}, status=422)
record = request("/sessions", "POST", setup, status=201)
path = "/sessions/" + record["id"]
try:
    assert request("/sessions", "POST", setup, status=201)["id"] == record["id"]
    request(path, "PATCH")
    data = {"concept_id": "A", "provider": "assisted", "confirmed": True}
    incomplete = {**data, "confirmed_text": "प्रशिक्षक से मिलूंगा", "idempotency_key": str(uuid4())}
    request(path + "/attempts", "POST", {**incomplete, "confirmed": False}, status=422)
    first = request(path + "/attempts", "POST", incomplete)["attempts"][-1]
    assert first["suggestion"] == "follow_up" and first["missing"] == ["नीली मेज"]
    assert len(request(path + "/attempts", "POST", incomplete)["attempts"]) == 1
    negated = {**incomplete, "confirmed_text": "नीली मेज पर trainer से नहीं मिलूंगा", "idempotency_key": str(uuid4())}
    assert request(path + "/attempts", "POST", negated)["attempts"][-1]["suggestion"] == "uncertain"
    corrected = {**incomplete, "confirmed_text": "नीली मेज पर trainer से मिलूंगा", "idempotency_key": str(uuid4())}
    last = request(path + "/attempts", "POST", corrected)["attempts"][-1]
    assert last["suggestion"] == "possible_understanding" and last["human_review_required"]
    request(path + "/attempts", "POST", {**corrected, "idempotency_key": str(uuid4())}, status=409)
    request(path + "/advance", "POST", {"concept_id": "A"})
    request(path + "/advance", "POST", {"concept_id": "A"}, status=409)
    request(path + "/advance", "POST", {"concept_id": "B", "skip": True})
    request(path + "/advance", "POST", {"concept_id": "C", "skip": True})
    reviewed = request(path + "/reviews", "POST", {"outcome": "follow_up", "note": "अभ्यास फिर से करें।"})
    assert reviewed["status"] == "reviewed" and reviewed["skipped"] == ["B", "C"]
    assert request(path)["attempts"] == reviewed["attempts"]
    assert request(path)["review"]["outcome"] == "follow_up"
    print("PASS consent, idempotency, confirmation, incomplete/negated/corrected rubric, retry cap, skips, and supervisor review")
finally:
    request(path, "DELETE", status=204)
request(path, status=404)
print("PASS deletion")
