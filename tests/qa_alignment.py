"""Deterministic regression tests for the independent QA findings."""
import json
from unittest.mock import patch

from backend import instructor

goals = {key:key for key in ("A1","A2","A3","B1","B2","C1","C2")}
context = {"action":"speak", "history":[{"worker":"","instructor":"Who would you tell?"}],
           "focus":"A", "objectives":goals, "output_locale":"en-IN", "evidence":{},
           "turn_number":2}


def mock_turn(worker, intent, observations=(), spoken=None, question="", **updates):
    draft = json.dumps({"spoken":"Assessment", "intent":intent, "observations":list(observations),
                        "open_question":question, "discussed":["A","B","C"]})
    with patch.object(instructor, "chat", side_effect=[draft, spoken or "Here's what the question means."]):
        return instructor.respond({**context, **updates}, worker, goals)


wrong = "I will tell the guard, not the supervisor."
polluted = [{"concept":code, "status":"uncertain", "quote":"the guard"} for code in goals]
turn = mock_turn(wrong,"answer",polluted)
assert all(item["concept"][0] == "A" for item in turn["observations"])
assert not turn["discussed"]
original = {"A1":{"status":"contradiction","concept":"A1","quote":"not the supervisor","turn":1}}
fixed = "Actually, I’ll notify the site supervisor about cables across the path beside the loading bay."
turn = mock_turn(fixed,"correction",evidence=original)
assert {item["concept"] for item in turn["observations"] if item["status"] == "demonstrated"} == {"A1","A2","A3"}
effective = instructor.effective_evidence(original,turn["observations"],turn["intent"],2)
assert effective["A1"]["status"] == "demonstrated" and original["A1"]["status"] == "contradiction"
assert all(item["quote"] in fixed for item in turn["observations"])
assert "all" not in turn["spoken"].lower()
location_only = "gate के पास"
turn = mock_turn(location_only, "answer", [
    {"concept":code, "status":"demonstrated","quote":location_only} for code in ("A1","A2","A3")
])
assert [item["concept"] for item in turn["observations"]] == ["A3"]
turn = mock_turn("Actually I meant something else.","correction")
assert "clarify" in turn["spoken"] and not turn["observations"]
text = "What do you mean by the question?"
turn = mock_turn(text,"question",spoken="All points are covered.",question=text)
assert turn["intent"] == "clarification" and not turn["open_question"] and "covered" not in turn["spoken"]
assert mock_turn("Please repeat the question.","answer")["intent"] == "repeat"
assert mock_turn("Can you explain this simply in simpler words?","answer")["intent"] == "simplify"
assert mock_turn("I would keep working if nobody was hurt.","finish")["intent"] != "finish"
assert mock_turn("Please finish this practice.","answer")["intent"] == "finish"
text = "If the supervisor isn’t available today, who should I contact?"
turn = mock_turn(text,"question",question=text)
assert turn["open_question"] == text and "policy" in turn["spoken"]
print("PASS scoped evidence, unseen correction, authoritative progress, clarification, repeat, finish and alternate reporting")

for text in ("Foreman ko bataunga ki cement ki boriyaan giri hain.",
             "Actually, I’ll inform the supervisor that lohe ki rods are scattered beside the loading bay.",
             "I’ll tell the person in charge there are steel couplers strewn near the ramp."):
    turn = mock_turn(text, "answer")
    by_code = {item["concept"]:item["quote"] for item in turn["observations"] if item["status"] == "demonstrated"}
    assert {"A1","A2"} <= by_code.keys(), (text, turn)
    assert all(quote in text for quote in by_code.values())
for text in ("I would report it to the supervisor.",
             "Main supervisor ko khabar karunga.",
             "I’ll flag the incident to my team lead."):
    turn = mock_turn(text, "answer", focus="B")
    assert any(item["concept"] == "B2" and item["status"] == "demonstrated" for item in turn["observations"]), turn
for text in ("I would not report it to the supervisor.",
             "Main report nahi karunga.", "Should I report it?"):
    turn = mock_turn(text, "question" if text.endswith("?") else "answer", focus="B")
    assert not any(item["concept"] == "B2" and item["status"] == "demonstrated" for item in turn["observations"]), turn
print("PASS post-submission hazard and reporting paraphrases, exact quotes, negation and questions")

text = "Agar samajh na aaye ki kisko batana hai to main apne supervisor se poochunga"
turn = mock_turn(text, "answer", [{"concept":"B2", "status":"demonstrated", "quote":"batana hai"}], focus="B")
assert {item["concept"] for item in turn["observations"]} == {"C1"}
print("PASS out-of-order reporting-process answer does not credit a close-call report")
