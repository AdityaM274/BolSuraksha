"""Validates instructor output and exercises real conversational HTTP turns with --live."""
import json
import os
import sys
from time import perf_counter
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4
from unittest.mock import patch

from backend import instructor
from backend.instructor import decode

observed = {"concept":"A/location", "status":"demonstrated", "quote":"near the gate"}
sample = {"spoken":"Which path was blocked?", "intent":"answer", "observations":[observed],
          "open_question":"", "discussed":["A"]}
assert not decode(json.dumps(sample), "It was near the gate.", {"A/location"})["assessment_deferred"]
for bad in (
    {**sample, "observations":[{**observed, "quote":"made up"}]},
    {**sample, "intent":"question"},
    {**sample, "observations":[{**observed, "concept":"invented"}]},
    {**sample, "discussed":["Z"]},
):
    result = decode(json.dumps(bad), "It was near the gate.", {"A/location"})
    assert result["spoken"] == sample["spoken"] and result["assessment_deferred"] and not result["observations"]
with patch.object(instructor, "chat", side_effect=[TimeoutError(), "I can still explain the practice topic."]):
    result = instructor.respond({"action":"speak","history":[]}, "What does that mean?", {"A1"})
    assert result["assessment_deferred"] and result["spoken"] and not result["observations"]
with patch.object(instructor, "chat", side_effect=TimeoutError()):
    try:
        instructor.respond({"action":"open","history":[]}, "", {"A1"})
    except instructor.SemanticUnavailable:
        pass
    else:
        raise AssertionError("Tutor timeout should return a retryable failure")
print("PASS invalid assessment is isolated from valid dialogue; evidence must be grounded")


def call(path, method="GET", body=None, status=200):
    request = Request(os.environ.get("BOLSURAKSHA_URL", "http://127.0.0.1:3000") + "/api/" + path,
                      data=None if body is None else json.dumps(body).encode(), method=method,
                      headers={"Content-Type":"application/json"})
    try:
        response = urlopen(request, timeout=15)
    except HTTPError as error:
        response = error
    with response:
        assert response.status == status, (path, response.status, response.read())
        return json.load(response) if status != 204 else None


if __name__ == "__main__" and "--live" in sys.argv:
    setup = {"worker_alias":"W981","module_id":"site-reporting","consent":True,
             "provider_consent":True,"idempotency_key":str(uuid4())}
    call("conversations", "POST", {**setup,"provider_consent":False}, 422)
    record = call("conversations","POST",setup,201)
    assert call("conversations","POST",setup,201)["id"] == record["id"]
    sid = record["id"]
    session = "sessions/" + sid
    path = "conversations/" + sid + "/turns"

    def send(action, text=""):
        body = {"idempotency_key":str(uuid4()),"action":action,"text":text,"output_language":"hi-IN"}
        started = perf_counter()
        result = call(path,"POST",body)
        elapsed = round((perf_counter()-started)*1000)
        assert call(path,"POST",body) == result
        turn = result["turn"]
        print(action, turn["intent"], turn["model_ms"], elapsed, "ms",
              "deferred=" + str(turn["assessment_deferred"]),
              [(item["concept"].split("/")[0],item["status"]) for item in turn["observations"]])
        return result

    try:
        send("open")
        question = send("speak", "What does a close call mean? Could you explain it simply?")
        assert question["turn"]["spoken"] and not question["turn"]["observations"]
        partial = send("speak", "मैं supervisor को बताऊंगा कि सामान से रास्ता block हो गया है।")
        assert not any(item["concept"] == "A3" for item in partial["turn"]["observations"]), ascii(partial["turn"]["observations"])
        follow = send("speak", "मैं बताऊंगा कि वह main gate के पास है।")
        assert any(item["concept"] == "A3" and item["status"] == "demonstrated" for item in follow["turn"]["observations"]), ascii(follow["turn"])
        send("speak", "Can you explain that in simpler words?")
        send("speak", "मेरा मतलब main gate नहीं, side gate के पास है।")
        send("speak", "Who specifically is the supervisor on this site today?")
        assert send("end")["status"] == "pending_review"
        stored = call(session)
        report = stored["learning_report"]
        assert len(stored["dialogue"]["turns"]) == 8
        assert report["human_review_required"] and report["worker_alias"] == "W981"
        assert report["unresolved_questions"]
        assert report["evidence"].get("A3", {}).get("status") == "demonstrated", ascii(report["evidence"])
        call(session+"/reviews","POST",{"outcome":"reviewed","note":"Synthetic check"})
        assert call(session)["status"] == "reviewed"
        print("PASS real dialogue, exact duplicates, draft and persisted review")
    finally:
        call(session,"DELETE",status=204)
elif __name__ == "__main__" and "--keyless" in sys.argv:
    assert not call("capabilities")["sarvam_configured"]
    call("conversations","POST",{"worker_alias":"W981","module_id":"site-reporting","consent":True,
         "provider_consent":True,"idempotency_key":str(uuid4())},503)
    print("PASS cloud conversation unavailable without credentials")
