"""Fixed prompt and speech locale checks. --live sends synthetic clips to Sarvam."""
import json
import os
import sys
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

from backend import instructor
from backend.locales import REGIONAL
from tests.conversation_smoke import call

context = {"action":"open", "history":[], "objectives":{"A1":"recipient"}, "focus":"A", "evidence":{}}
for locale, translations in REGIONAL.items():
    result = instructor.respond({**context, "output_locale":locale}, "", {"A1"})
    assert result["spoken"] == translations["opening"] and not result["observations"]
    with patch.object(instructor, "chat", return_value=json.dumps({
        "spoken":"Assessment","intent":"uncertain","observations":[],"open_question":"","discussed":[]
    })):
        result = instructor.respond({**context,"action":"speak","output_locale":locale}, "?", {"A1"})
        assert result["spoken"] == translations["A1"]
print("PASS regional fixed openings and grounded follow-up prompts")

if "--live" in sys.argv:
    base = os.environ.get("BOLSURAKSHA_URL", "http://127.0.0.1:3003")
    os.environ["BOLSURAKSHA_URL"] = base
    assert {"mr-IN","bn-IN"} <= set(call("capabilities")["conversation_locales"])
    setup = call("conversations","POST",{
        "worker_alias":"QA-REGION", "module_id":"site-reporting","consent":True,
        "provider_consent":True, "idempotency_key":str(uuid4())
    },201)
    path = "conversations/" + setup["id"] + "/turns"
    try:
        for index, (locale, spoken) in enumerate({
            "mr-IN":"मुख्य गेटजवळ चालण्याच्या वाटेत सामान पडले आहे.",
            "bn-IN":"মূল গেটের কাছে চলার পথে মালপত্র পড়ে আছে।",
        }.items()):
            audio_request = Request(base+"/api/speech/synthesize",data=json.dumps({
                "provider":"sarvam","locale":locale,"text":spoken
            }).encode(),headers={"Content-Type":"application/json"})
            with urlopen(audio_request,timeout=30) as response:
                wav = response.read()
                assert wav.startswith(b"RIFF")
            asr_request = Request(base+"/api/speech/transcribe?provider=sarvam&locale="+locale,data=wav,
                                  headers={"Content-Type":"audio/wav"})
            with urlopen(asr_request,timeout=30) as response:
                result = json.load(response)
                assert result["language"] == locale[:2] and result["text"].strip()
            local = Request(base+"/api/speech/transcribe?provider=local&locale="+locale,data=wav,
                            headers={"Content-Type":"audio/wav"})
            try:
                urlopen(local,timeout=5)
            except HTTPError as error:
                assert error.code == 422 and json.load(error)["error"]["code"] == "local_locale_unavailable"
            else:
                raise AssertionError("Unverified locale routed to local speech")
            result = call(path,"POST",{"action":"open" if index==0 else "help",
                                      "output_language":locale,"idempotency_key":str(uuid4())})
            assert result["turn"]["output_language"] == locale and result["turn"]["spoken"].strip()
            if locale == "bn-IN":
                assert any("\u0980" <= char <= "\u09ff" for char in result["turn"]["spoken"])
            print("PASS live",locale,"TTS, fixture recognition, tutor turn and local guard")
        result = call(path,"POST",{"action":"end","output_language":"bn-IN","idempotency_key":str(uuid4())})
        assert result["status"] == "pending_review" and result["turn"]["spoken"] == REGIONAL["bn-IN"]["review"]
        assert call("sessions/"+setup["id"])["learning_report"]["human_review_required"]
        print("PASS one session, two spoken locales and persistent supervisor report")
    finally:
        call("sessions/"+setup["id"],"DELETE",status=204)
