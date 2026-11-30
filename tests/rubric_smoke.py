"""Conservative Hindi rubric regressions. No model or audio is mocked."""
from backend.training import assess

cases = [
    ("A", "नीली वाली मेज पर प्रशिक्षक से मिलूँगा", "possible_understanding"),
    ("A", "नीले रंग की मेज पर trainer से मिलूंगा", "possible_understanding"),
    ("A", "नीली टेबल पर ट्रेनर से मिलूंगा", "possible_understanding"),
    ("A", "प्रशिक्षक से मिलूंगा", "follow_up"),
    ("A", "नीली मेज पर trainer से ना मिलूंगा", "uncertain"),
    ("A", "नीली मेज पर trainer है लेकिन लाल टेबल पर मिलूंगा", "uncertain"),
    ("A", "शायद नीली मेज पर trainer से मिलूंगा", "uncertain"),
    ("A", "मैं चाय पीऊंगा", "uncertain"),
    ("A", " ", "uncertain"),
    ("B", "trainer को report करूंगा", "possible_understanding"),
    ("C", "कार्ड trainer को वापस दूंगा", "possible_understanding"),
]
for concept, answer, expected in cases:
    result = assess(concept, answer)
    assert result["suggestion"] == expected, (concept, answer, result)
    assert result["human_review_required"]
print(f"PASS {len(cases)} conservative rubric cases")
