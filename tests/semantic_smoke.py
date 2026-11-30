"""Regression cases; the optional --live run spends existing Sarvam quota."""
import json
import sys
from pathlib import Path
import os
from unittest.mock import MagicMock, patch

from backend import semantic, training

CASES = [
    ("A", "पर्यवेक्षक को बताना है कि कहाँ खतरा है and किस चीज़ block कर रही है।", "possible_understanding"),
    ("B", "उसकी मदद करेंगे और पर्यवेक्षक को उसकी जानकारी देंगे।", "follow_up"),
    ("B", "चोट नहीं लगी तब भी supervisor को report करूंगा।", "possible_understanding"),
    ("B", "I will not report it to the supervisor.", "uncertain"),
    ("A", "Supervisor hazard location.", "uncertain"),
    ("B", "Supervisor report.", "uncertain"),
    ("B", "What does supervisor mean?", "uncertain"),
]


def main():
    for concept, text, expected in CASES:
        item = training.assess(concept, text, "site-reporting")
        assert item["suggestion"] == expected, (text, item)
    assert training.assess("B", CASES[-1][1], "site-reporting")["intent"] == "clarification"
    previous = [{"confirmed_text": "I will tell the supervisor about the blocked walkway."}]
    assert training.assess("A", "I will tell them its location.", "site-reporting", previous)["suggestion"] == "possible_understanding"
    previous.append({"confirmed_text": "I will not tell the supervisor."})
    assert training.assess("A", "I will tell them its location.", "site-reporting", previous)["suggestion"] == "uncertain"
    print("PASS seven cases, local same-question memory, and contradiction")

    rubric = {"hazard": ("blocked walkway",)}
    valid = {"intent":"answer", "concepts":[{"concept":"hazard","status":"supported","turn":0,"quote":"blocked walkway"}],
             "reason":"Named it.", "next_question":"", "spoken_feedback":"Point covered.", "human_review_required":True}
    semantic.validate(json.dumps(valid), rubric, "I saw a blocked walkway.", [])
    for broken in (
        {**valid, "intent":"invalid"},
        {**valid, "human_review_required":False},
        {**valid, "concepts":[{**valid["concepts"][0], "quote":"hallucinated quote"}]},
        {**valid, "concepts":[{**valid["concepts"][0], "concept":"new requirement"}]},
        {**valid, "concepts":[{**valid["concepts"][0], "turn":1}]},
    ):
        try:
            semantic.validate(json.dumps(broken), rubric, "I saw a blocked walkway.", [])
        except ValueError:
            pass
        else:
            raise AssertionError(broken)
    with patch.dict(os.environ, {"SARVAM_API_KEY":"test-only"}), patch.object(semantic, "urlopen", side_effect=TimeoutError):
        try:
            semantic.evaluate({"question":"?", "briefing":"."}, rubric, "test", [], "en-IN")
        except semantic.SemanticUnavailable:
            pass
        else:
            raise AssertionError("Failure was swallowed")
    invalid = {**valid, "concepts":[{**valid["concepts"][0], "quote":"made up"}]}
    responses = [MagicMock(), MagicMock()]
    for response, output in zip(responses, (invalid, valid)):
        response.__enter__.return_value.read.return_value = json.dumps(
            {"choices":[{"message":{"content":json.dumps(output)}}]}
        ).encode()
    with patch.dict(os.environ, {"SARVAM_API_KEY":"test-only"}), patch.object(semantic, "urlopen", side_effect=responses) as transport:
        result, _ = semantic.evaluate({"question":"?", "briefing":"."}, rubric, "I saw a blocked walkway.", [], "en-IN")
        assert result.concepts[0].quote == "blocked walkway" and transport.call_count == 2
    print("PASS semantic schema, grounded evidence, bounded validation retry and adapter timeout handling")

    if "--live" in sys.argv:
        key = next(line.partition("=")[2].strip().strip(chr(34)).strip(chr(39))
                   for line in Path(".env").read_text(encoding="utf-8-sig").splitlines()
                   if line.startswith("SARVAM_API_KEY="))
        with patch.dict(os.environ, {"SARVAM_API_KEY":key}):
            for concept, text, expected in CASES:
                question = next(item for item in training.SITE["concepts"] if item["id"] == concept)
                rubric = {label: {"examples": words} for label, words in training.SITE_RUBRIC[concept].items()}
                if concept == "B":
                    rubric["सूचना देना"]["meaning"] = "Report the close call. If the speaker could mean reporting information about the person instead of the incident, ask what would be reported."
                result, elapsed = semantic.evaluate(question, rubric, text, [], "hi-IN")
                print(f"LIVE {concept} {elapsed} ms: {result.intent};",
                      [(item.concept,item.status) for item in result.concepts], result.next_question)


if __name__ == "__main__":
    main()
