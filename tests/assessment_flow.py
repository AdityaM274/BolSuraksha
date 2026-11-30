"""Exercise assessment persistence through the running app. --live uses Sarvam."""
import json
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from tests.semantic_smoke import CASES

ROOT = "http://127.0.0.1:3000/api"
LIVE = "--live" in sys.argv


def request(path, method="GET", body=None, status=200):
    call = Request(ROOT + path, data=json.dumps(body).encode() if body is not None else None,
                   headers={"Content-Type": "application/json"}, method=method)
    try:
        response = urlopen(call, timeout=18)
    except HTTPError as exc:
        response = exc
    with response:
        assert response.status == status, (path, response.status, response.read())
        return json.load(response) if response.status != 204 else None


def session(concept):
    record = request("/sessions", "POST", {"module_id":"site-reporting", "worker_alias":"W983",
        "consent":True,"idempotency_key":str(uuid4())}, 201)
    path = "/sessions/" + record["id"]
    request(path, "PATCH")
    if concept == "B":
        request(path + "/advance", "POST", {"concept_id":"A","skip":True})
    return path


def submission(concept, text, *, enhanced=LIVE):
    return {"concept_id":concept, "confirmed_text":text, "confirmed":True, "provider":"assisted",
            "idempotency_key":str(uuid4()), "assessment_mode":"semantic" if enhanced else "local",
            "transcript_consent":enhanced, "output_language":"hi-IN"}


for index, (concept, text, expected) in enumerate(CASES, 1):
    path = session(concept)
    try:
        answer = submission(concept, text)
        result = request(path + "/attempts", "POST", answer)
        turn = result["last_turn"]
        assert turn["suggestion"] == expected, (text, turn)
        assert turn["human_review_required"]
        assert len(result["attempts"]) == (0 if index == 7 else 1)
        duplicate = request(path + "/attempts", "POST", answer)
        assert duplicate == result == request(path)
        if index == 7:
            assert len(result["conversation_turns"]) == 1 and turn["intent"] == "clarification"
        print(index, turn["suggestion"], turn["intent"], turn.get("assessment_ms", "-"), turn["assessment_provider"])
    finally:
        request(path, "DELETE", status=204)

path = session("A")
try:
    first = submission("A","I will tell the supervisor that materials are blocking the walkway.")
    second = submission("A","I will tell them it is near the main gate, and report its location.")
    result = request(path + "/attempts", "POST", first)
    assert result["last_turn"]["missing"] == ["जगह"], result["last_turn"]
    assert result["last_turn"]["next_caption"] == "How would you describe where the hazard is?"
    result = request(path + "/attempts", "POST", second)
    assert result["last_turn"]["suggestion"] == "possible_understanding", result["last_turn"]
    if LIVE:
        assert any(item["turn"] == 1 for item in result["last_turn"]["concept_assessment"])
    if LIVE:
        print("LIVE memory assessment:", result["attempts"][0]["assessment_ms"], result["last_turn"]["assessment_ms"], "ms")
    print("PASS same-question detail follow-up and cumulative result")
finally:
    request(path, "DELETE", status=204)

if not request("/capabilities")["sarvam_configured"]:
    path = session("A")
    try:
        enhanced = submission("A", "I will tell the supervisor that materials are blocking the walkway.", enhanced=True)
        request(path + "/attempts", "POST", enhanced, 503)
        assert request(path)["attempts"] == []
        fallback = {**enhanced,"assessment_mode":"local","transcript_consent":False}
        assert len(request(path + "/attempts", "POST", fallback)["attempts"]) == 1
        print("PASS keyless failure leaves attempts unchanged; explicit local retry")
    finally:
        request(path, "DELETE", status=204)
