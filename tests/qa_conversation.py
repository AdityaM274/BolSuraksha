"""Reproduce the independent QA scenarios against the configured app."""
from uuid import uuid4
from tests.conversation_smoke import call

setup = {"worker_alias":"QA-RELEASE","module_id":"site-reporting","consent":True,"provider_consent":True}
record = call("conversations","POST",{**setup,"idempotency_key":str(uuid4())},201)
session = "sessions/" + record["id"]
path = "conversations/" + record["id"] + "/turns"


def turn(text="", action="speak"):
    body = {"idempotency_key":str(uuid4()),"action":action,"text":text,"output_language":"en-IN"}
    result = call(path,"POST",body)
    assert call(path,"POST",body) == result
    print(result["status"], result["turn"]["intent"], [item["concept"] for item in result["turn"]["observations"]])
    return result


try:
    turn(action="open")
    wrong = turn("Main guard ko bolunga aur samaan hata dunga, supervisor ko nahi bolunga")
    assert all(item["concept"].startswith("A") for item in wrong["turn"]["observations"])
    assert call(session)["dialogue"]["discussed"] == ["A"]
    corrected = turn("Nahi sorry, guard nahi, main supervisor ko bataunga ki store room ke samne pipes rakhe hain")
    assert corrected["turn"]["intent"] == "correction"
    observed = call(session)["dialogue"]["evidence"]
    assert all(observed.get(code, {}).get("status") == "demonstrated" for code in ("A1","A2","A3")), ascii(corrected)
    assert call(session)["dialogue"]["discussed"] == ["A"]
    alternate = turn("Agar supervisor phone na uthaye ya site par na ho to kisse bolun?")
    assert "policy" in alternate["turn"]["spoken"] and alternate["turn"]["open_question"]
    clarification = turn("Samajh nahi aaya, aap kya pooch rahe ho?")
    assert clarification["turn"]["intent"] == "clarification" and not clarification["turn"]["open_question"]
    ordinary = turn("Kuch nahi hua to kaam chalu rakhunga")
    assert ordinary["status"] == "question" and ordinary["turn"]["intent"] != "finish"
    variant = turn("If the supervisor is away, who is the alternate contact?")
    assert variant["turn"]["open_question"] and "policy" in variant["turn"]["spoken"]
    off_order = turn("Agar samajh na aaye ki kisko batana hai to main apne supervisor se poochunga")
    assert off_order["status"] == "question" and "all" + " points" not in off_order["turn"]["spoken"].lower()
    assert call(session)["dialogue"]["evidence"].get("C1", {}).get("status") == "demonstrated"
    assert not any(item["concept"].startswith("B") for item in off_order["turn"]["observations"])
    turn(action="end")
    report = call(session)["learning_report"]
    assert report["corrected_misunderstandings"] and not any(item["concept"] == "A1" for item in report["contradictions"])
    assert len(report["unresolved_questions"]) == 2
    assert report["human_review_required"]
    call(session+"/reviews","POST",{"outcome":"reviewed","note":"Synthetic independent QA regression"})
    assert call(session)["status"] == "reviewed"
    print("PASS independent QA scenarios, paraphrase, duplicates and persisted report")
finally:
    call(session,"DELETE",status=204)

# A separate session covers the final QA report's unseen wording without
# inheriting evidence from the published regression scenarios.
record = call("conversations","POST",{**setup,"idempotency_key":str(uuid4())},201)
session = "sessions/" + record["id"]
path = "conversations/" + record["id"] + "/turns"
try:
    turn(action="open")
    turn("Foreman ko bataunga ki cement ki boriyaan giri hain beside the loading bay.")
    evidence = call(session)["dialogue"]["evidence"]
    assert all(evidence.get(code, {}).get("status") == "demonstrated" for code in ("A1","A2","A3"))
    turn("I would report it to the supervisor even if nobody was injured.")
    evidence = call(session)["dialogue"]["evidence"]
    assert evidence["B2"]["status"] == "demonstrated"
    print("PASS live concrete material paraphrase, location and close-call reporting")
finally:
    call(session,"DELETE",status=204)
