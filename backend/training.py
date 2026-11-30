"""Fictional Hindi module and transactional local training records."""

import json
import os
import re
import sqlite3
import unicodedata
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.locales import REGIONAL, SpeechLocale
from backend import instructor, public_demo, semantic

router = APIRouter(prefix="/api")
DB = Path(public_demo.DB_PATH) if public_demo.ENABLED else Path(os.getenv("BOLSURAKSHA_DB", "bolsuraksha.sqlite3"))
MODULE = {
    "id": "mock-orientation", "version": 1, "locale": "hi-IN",
    "title": "अभ्यास परिचय", "demo_only": True,
    "notice": "यह एक प्रदर्शन है। यह वास्तविक स्थल सुरक्षा प्रशिक्षण नहीं है।",
    "concepts": [
        {"id": "A", "question": "अभ्यास शुरू होने से पहले आप किससे और कहाँ मिलेंगे?",
         "briefing": "अभ्यास से पहले नीली मेज पर प्रशिक्षक से मिलें।"},
        {"id": "B", "question": "अगर अभ्यास का संकेत खराब हो, तो आप क्या करेंगे?",
         "briefing": "खराब अभ्यास संकेत के बारे में प्रशिक्षक को बताएं।"},
        {"id": "C", "question": "अभ्यास के बाद आप अभ्यास कार्ड का क्या करेंगे?",
         "briefing": "अभ्यास के बाद अभ्यास कार्ड प्रशिक्षक को लौटाएं।"},
    ],
}
SITE = {
    "id": "site-reporting", "version": 1, "locale": "hi-IN",
    "title": "निर्माण स्थल पर खतरे की सूचना", "title_en": "Construction demo · report a hazard",
    "demo_only": True, "source": "https://www.osha.gov/sites/default/files/publications/OSHA3886.pdf",
    "notice": "यह केवल उदाहरण है। यह वास्तविक प्रशिक्षण या काम की अनुमति नहीं है।",
    "concepts": [
        {"id":"A", "question":"रास्ते में बिखरा सामान दिखे तो किसे बताएँगे और क्या जानकारी देंगे?",
         "briefing":"इस उदाहरण में रास्ते में बिखरा सामान दिखे तो पर्यवेक्षक को खतरा और उसकी जगह बताएँ।",
         "question_en":"Who would you tell about materials blocking a walkway, and what would you tell them?",
         "briefing_en":"In this example, tell the supervisor what is blocking the walkway and where it is."},
        {"id":"B", "question":"कोई चोट लगने से बाल बाल बचे तो क्या करेंगे?",
         "briefing":"चोट न लगे तब भी बाल बाल बचने की घटना की जानकारी पर्यवेक्षक को दें।",
         "question_en":"What would you do after a close call if nobody was hurt?",
         "briefing_en":"Report the close call to the supervisor even if nobody was hurt."},
        {"id":"C", "question":"अगर समझ न आए कि खतरे की खबर किसे देनी है तो क्या करेंगे?",
         "briefing":"खतरे की सूचना देने की प्रक्रिया स्पष्ट न हो तो पर्यवेक्षक से पूछें।",
         "question_en":"What would you do if you were unsure how to report a hazard?",
         "briefing_en":"Ask the supervisor how to report it if the reporting process is unclear."},
    ],
}
MODULES = {item["id"]: item for item in (MODULE, SITE)}
SUPERVISOR = ("पर्यवेक्षक", "सुपरवाइजर", "सुपरवाइज़र", "supervisor", "site supervisor", "foreman")
SITE_RUBRIC = {
    "A": {"पर्यवेक्षक": SUPERVISOR, "खतरा": ("बिखरा सामान", "सामान", "मलबा", "materials", "obstruction", "blockage", "blocked", "hazard", "खतरा", "block", "blocking"),
          "जगह": ("जगह", "स्थान", "लोकेशन", "location", "where", "कहाँ", "कहां")},
    "B": {"पर्यवेक्षक": SUPERVISOR, "सूचना देना": ("बताऊंगा", "बताऊँगा", "बताऊंगी", "रिपोर्ट", "सूचना", "report", "tell", "inform", "जानकारी देंगे", "जानकारी दूंगा", "जानकारी देनी है", "बताएंगे", "बताएँगे")},
    "C": {"पर्यवेक्षक": SUPERVISOR, "पूछना": ("पूछूंगा", "पूछूँगा", "पूछूंगी", "पूछना", "ask", "clarify")},
}
TRAINER = ("प्रशिक्षक", "ट्रेनर", "trainer", "instructor", "ट्रैनर")
RUBRIC = {
    "A": {"प्रशिक्षक": TRAINER, "नीली मेज": ("नीली मेज", "नीली मेज़", "नीली वाली मेज", "नीली वाली मेज़", "नीले रंग की मेज", "नीले रंग की मेज़", "नीली टेबल", "नीले रंग की टेबल", "नीले डेस्क", "ब्लू डेस्क", "ब्लू टेबल", "blue desk", "blue table")},
    "B": {"प्रशिक्षक": TRAINER, "सूचना देना": ("बताऊंगा", "बताऊँगा", "बताएंगे", "बताएँगे", "बताना", "सूचना दूंगा", "सूचना दूँगा", "report", "बताऊंगी")},
    "C": {"प्रशिक्षक": TRAINER, "अभ्यास कार्ड": ("कार्ड", "card"), "कार्ड लौटाना": ("लौटाऊंगा", "लौटाऊँगा", "लौटाऊंगी", "लौटाना", "वापस दूंगा", "वापस दूँगा", "return", "give back")},
}
NEGATION = ("नहीं", "नही", "मत", "बिना", "never", "not", "don't", "न", "ना", "won't", "will not")
UNCERTAINTY = ("शायद", "पता नहीं", "पक्का नहीं", "maybe", "not sure", "मालूम नहीं", "लगता है", "याद नहीं", "i think")
CONTRADICTIONS = {
    "A": ("लाल मेज", "लाल मेज़", "red desk", "हरी मेज", "green desk", "red table", "लाल टेबल", "गार्ड", "guard", "घर जाऊंगा", "घर जाऊँगा"),
    "B": ("छिपाऊंगा", "छिपाऊँगा", "ignore", "फेंक दूंगा", "नज़रअंदाज़", "अलग रख दूंगा"),
    "C": ("रख लूंगा", "रख लूँगा", "फेंक दूंगा", "keep it"),
}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def db():
    connection = sqlite3.connect(DB, timeout=5)
    try:
        connection.execute("PRAGMA foreign_keys=ON")
        with connection:
            yield connection
    finally:
        connection.close()


def initialize():
    with db() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS training_sessions (
                id TEXT PRIMARY KEY, creation_key TEXT UNIQUE NOT NULL,
                updated_at TEXT NOT NULL, record TEXT NOT NULL
            )
        """)
        if public_demo.ENABLED and "owner" not in {row[1] for row in connection.execute("PRAGMA table_info(training_sessions)")}:
            connection.execute("ALTER TABLE training_sessions ADD COLUMN owner TEXT NOT NULL DEFAULT ''")


def owner_filter():
    if public_demo.ENABLED:
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=public_demo.SESSION_HOURS)).isoformat()
        return " AND owner=? AND updated_at>=?", (public_demo.OWNER.get(), cutoff)
    return "", ()


def get_record(connection, session_id: UUID):
    scope, values = owner_filter()
    row = connection.execute(
        "SELECT record FROM training_sessions WHERE id=?" + scope, (str(session_id), *values),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Session not found")
    return json.loads(row[0])


def save(connection, record):
    scope, values = owner_filter()
    record["updated_at"] = now()
    connection.execute("UPDATE training_sessions SET record=?, updated_at=? WHERE id=?" + scope,
                       (json.dumps(record, ensure_ascii=False), record["updated_at"], record["id"], *values))
    return record


def tokens(text: str) -> str:
    return " ".join(re.findall(r"[\w\u0900-\u097f']+", unicodedata.normalize("NFC", text).casefold()))


def rubric_for(concept_id: str, module_id: str) -> dict:
    return (SITE_RUBRIC if module_id == SITE["id"] else RUBRIC)[concept_id]


def speech_intent(text: str) -> str:
    normalized = tokens(text)
    if normalized in ("repeat", "repeat the question", "दोहराएँ", "दोहराएं", "फिर से सुनाएं"):
        return "repeat"
    if normalized in ("let me correct that", "i want to correct my answer", "please let me correct my answer",
                      "मैं जवाब सुधारना चाहता हूँ", "जवाब सुधारना है", "फिर से जवाब दूंगा"):
        return "correction"
    if re.match(r"^(what does |what do you mean|can you explain|could you explain|.* का मतलब क्या|कृपया समझा)", normalized):
        return "clarification"
    return "answer"


def assess(concept_id: str, text: str, module_id: str = MODULE["id"], previous=()) -> dict:
    rubric = rubric_for(concept_id, module_id)
    intent = speech_intent(text)
    matched = []
    negated = False
    ambiguous = False
    normalized = tokens(text)
    if intent == "answer":
        missing_context = False
        action_seen = False
        for turn in [*(item["confirmed_text"] for item in previous), text]:
            words = tokens(turn)

            def has(phrase):
                return f" {tokens(phrase)} " in f" {words} "

            # Negation of an injury is compatible with reporting the event.
            scoped = re.sub(r"(?:चोट (?:नहीं|नही|ना|न) (?:लगी|लगे|लगने)|(?:nobody|no one|no worker) (?:was |got )?(?:hurt|injured)|no injur(?:y|ies))", "", words)
            negated |= any(f" {tokens(phrase)} " in f" {scoped} " for phrase in NEGATION)
            contradictions = CONTRADICTIONS[concept_id] if module_id == MODULE["id"] else (("ignore", "छिपाऊंगा", "छिपाऊँगा", "नज़रअंदाज़"))
            negated |= any(map(has, contradictions))
            ambiguous |= any(map(has, UNCERTAINTY))
            found = [label for label, phrases in rubric.items() if any(map(has, phrases))]
            if module_id == SITE["id"]:
                # A short list of nouns is not evidence of an intended action.
                action = re.search(r"बत|पूछ|देनी|देना|देंगे|दूंगा|करू|करें|करेंगे|करूँ|will |would |should |(?:report|tell|ask|inform) (?:it|the|to|my|a)", words)
                action_seen |= bool(action)
                if not action:
                    found = []
                if concept_id == "B":
                    if re.search(r"घटना|चोट|बाल बाल|near miss|close call", words):
                        missing_context = False
                    elif re.search(r"(?:उसकी जानकारी|उसको|them about it)", words):
                        missing_context = True
                        found = [label for label in found if label != "सूचना देना"]
            matched.extend(label for label in found if label not in matched)
    else:
        missing_context = False
        action_seen = False
    missing = [label for label in rubric if label not in matched]
    if intent != "answer" or not normalized or negated or ambiguous or not matched:
        suggestion, reason = "uncertain", "उत्तर स्पष्ट नहीं है।"
    elif missing or missing_context:
        suggestion, reason = "follow_up", "ज़रूरी जानकारी छूट गई है।"
    else:
        suggestion, reason = "possible_understanding", "उत्तर में अपेक्षित बातें मिलीं।"
    return {"suggestion": suggestion, "reason": reason, "matched": matched, "missing": missing,
            "intent": intent, "contradiction": negated, "missing_context": missing_context,
            "fragment": module_id == SITE["id"] and not action_seen and len(normalized.split()) <= 4,
            "human_review_required": True}


POINT_PROMPTS = {
    "पर्यवेक्षक": ("किसे बताएँगे?", "Who would you tell?"),
    "प्रशिक्षक": ("किससे बात करेंगे?", "Who would you speak to?"),
    "खतरा": ("कौन सी चीज़ रास्ता रोक रही है?", "What is blocking the walkway?"),
    "जगह": ("आप खतरे की जगह कैसे बताएँगे?", "How would you describe where the hazard is?"),
    "सूचना देना": ("आप किस घटना की जानकारी देंगे?", "What event would you report?"),
    "पूछना": ("आप क्या पूछेंगे?", "What would you ask?"),
    "नीली मेज": ("आप कहाँ मिलेंगे?", "Where would you meet?"),
    "अभ्यास कार्ड": ("कौन सी चीज़ लौटाएँगे?", "What would you return?"),
    "कार्ड लौटाना": ("कार्ड का क्या करेंगे?", "What would you do with the card?"),
}


def feedback(result: dict, question: dict, language: str) -> dict:
    english = language == "en-IN"
    intent = result["intent"]
    if intent == "repeat":
        spoken = question.get("question_en", "Please listen to the question again.") if english else question["question"]
    elif intent == "clarification" and result.get("defines_supervisor"):
        spoken = ("A supervisor is the person overseeing this work. Try the question again." if english else
                  "पर्यवेक्षक वह व्यक्ति है जो काम की देखरेख करता है। अब फिर से जवाब दें।")
    elif intent == "clarification":
        spoken = (question.get("briefing_en", "Please ask your supervisor to clarify.") if english else question["briefing"])
    elif intent == "correction":
        spoken = "Please say your corrected answer." if english else "अपना सुधारा हुआ जवाब बोलें।"
    elif result["suggestion"] == "possible_understanding":
        spoken = "Your answer covered the expected points. A supervisor will review it." if english else "आपने ज़रूरी बातें बताईं। पर्यवेक्षक इसकी समीक्षा करेंगे।"
    elif result.get("contradiction"):
        spoken = "I heard a possible contradiction. Please clarify what action you would take." if english else "कुछ बातें विरोध में लगीं। स्पष्ट करें कि आप क्या करेंगे।"
    elif result["missing"]:
        hi, en = POINT_PROMPTS[result["missing"][0]]
        spoken = en if english else hi
    elif result["suggestion"] == "follow_up":
        spoken = "What event would you report?" if english else "आप किस घटना की जानकारी देंगे?"
    else:
        spoken = "Please explain your answer in your own words." if english else "अपना जवाब अपने शब्दों में समझाएँ।"
    return {**result, "spoken_feedback": spoken, "next_question": "" if result["suggestion"] == "possible_understanding" else spoken}


class Setup(BaseModel):
    module_id: Literal["mock-orientation", "site-reporting"] = "mock-orientation"
    worker_alias: str = Field(pattern=r"^W[0-9]{3,6}$")
    consent: Literal[True]
    idempotency_key: UUID


class Attempt(BaseModel):
    concept_id: Literal["A", "B", "C"]
    confirmed_text: str = Field(max_length=500)
    asr_text: str | None = Field(default=None, max_length=500)
    assessment_mode: Literal["local", "semantic"] = "local"
    transcript_consent: bool = False
    output_language: Literal["hi-IN", "en-IN"] = "hi-IN"
    confirmed: Literal[True]
    provider: Literal["faster-whisper", "sarvam", "assisted"]
    idempotency_key: UUID


class Advance(BaseModel):
    concept_id: Literal["A", "B", "C"]
    skip: bool = False


class Review(BaseModel):
    outcome: Literal["reviewed", "follow_up"]
    note: str = Field(max_length=500)


@router.get("/modules")
def modules():
    return list(MODULES.values())


@router.get("/modules/{module_id}")
def module(module_id: str):
    if module_id not in MODULES:
        raise HTTPException(404, "Module not found")
    return MODULES[module_id]


@router.get("/sessions")
def sessions():
    scope, values = owner_filter()
    with db() as connection:
        return [json.loads(row[0]) for row in connection.execute(
            "SELECT record FROM training_sessions WHERE 1=1" + scope + " ORDER BY updated_at DESC LIMIT 30", values)]


@router.post("/sessions", status_code=201)
def create(payload: Setup):
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        scope, values = owner_filter()
        creation_key = str(payload.idempotency_key)
        if public_demo.ENABLED:
            creation_key = public_demo.OWNER.get() + ":" + creation_key
            connection.execute("DELETE FROM training_sessions WHERE updated_at<?", (values[1],))
        row = connection.execute("SELECT record FROM training_sessions WHERE creation_key=?" + scope,
                                 (creation_key, *values)).fetchone()
        if row:
            record = json.loads(row[0])
            if record["worker_alias"] != payload.worker_alias or record["module_id"] != payload.module_id:
                raise HTTPException(409, "Session key already used")
            return record
        if public_demo.ENABLED and connection.execute(
            "SELECT COUNT(*) FROM training_sessions WHERE 1=1" + scope, values
        ).fetchone()[0] >= 3:
            raise HTTPException(429, "Delete a previous demo session before starting another.")
        selected = MODULES[payload.module_id]
        record = {
            "id": str(uuid4()), "module_id": selected["id"], "module_version": selected["version"],
            "locale": selected["locale"], "worker_alias": payload.worker_alias, "consent": True,
            "status": "briefing", "concept_index": 0, "attempts": [], "skipped": [],
            "review": None, "created_at": now(), "updated_at": now(),
        }
        fields = (record["id"], creation_key, record["updated_at"], json.dumps(record))
        if public_demo.ENABLED:
            connection.execute("INSERT INTO training_sessions VALUES (?, ?, ?, ?, ?)",
                               (*fields, public_demo.OWNER.get()))
        else:
            connection.execute("INSERT INTO training_sessions VALUES (?, ?, ?, ?)", fields)
        return record


@router.get("/sessions/{session_id}")
def session(session_id: UUID):
    with db() as connection:
        return get_record(connection, session_id)


@router.patch("/sessions/{session_id}")
def start_briefing(session_id: UUID):
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, session_id)
        if record.get("dialogue") is not None:
            raise HTTPException(409, "Use the conversation start action")
        if record["status"] == "briefing":
            record["status"] = "question"
            return save(connection, record)
        if record["status"] != "question":
            raise HTTPException(409, "Session is no longer in the briefing")
        return record


@router.post("/sessions/{session_id}/attempts")
def attempt(session_id: UUID, payload: Attempt):
    text = payload.confirmed_text.strip()
    if not text:
        raise HTTPException(422, "Confirm a nonempty transcript")
    key = str(payload.idempotency_key)

    def prior_turn(record):
        for item in [*record["attempts"], *record.get("conversation_turns", [])]:
            if item["idempotency_key"] == key:
                fields = ("concept_id", "provider", "asr_text", "assessment_mode", "output_language")
                defaults = {"assessment_mode": "local", "output_language": "hi-IN"}
                if item["confirmed_text"] != text or any(
                    item.get(field, defaults.get(field)) != getattr(payload, field) for field in fields
                ):
                    raise HTTPException(409, "Attempt key already used")
                return True
        return False

    with db() as connection:
        snapshot = get_record(connection, session_id)
    if prior_turn(snapshot):
        return snapshot
    if snapshot.get("dialogue") is not None or snapshot["status"] != "question":
        raise HTTPException(409, "This question is no longer active")
    question = MODULES[snapshot["module_id"]]["concepts"][snapshot["concept_index"]]
    if question["id"] != payload.concept_id:
        raise HTTPException(409, "This question is no longer active")
    earlier = [item for item in snapshot["attempts"] if item["concept_id"] == payload.concept_id]
    non_answers = [item for item in snapshot.get("conversation_turns", []) if item["concept_id"] == payload.concept_id]
    if len(non_answers) >= 12:
        raise HTTPException(409, "Conversation limit reached. Ask your supervisor or move on.")
    last_correction = max((item["created_at"] for item in non_answers if item["intent"] == "correction"), default="")
    context = [item for item in earlier if item["created_at"] > last_correction]
    rule = assess(payload.concept_id, text, snapshot["module_id"], context)
    if rule["intent"] == "clarification" and re.search("supervisor|पर्यवेक्षक|सुपरवाइजर", text, re.I):
        rule["defines_supervisor"] = True
    result = feedback(rule, question, payload.output_language)
    result["assessment_provider"] = "local"
    if snapshot["module_id"] == MODULE["id"] and payload.assessment_mode == "local":
        standalone = assess(payload.concept_id, text, snapshot["module_id"])
        if standalone["suggestion"] == "possible_understanding":
            rule = standalone
            result = feedback(rule, question, payload.output_language)
            result["assessment_provider"] = "local"
    if payload.assessment_mode == "semantic" and rule["intent"] == "answer" and not (rule["contradiction"] or rule["fragment"] or rule["missing_context"]):
        if not payload.transcript_consent:
            raise HTTPException(422, "Consent is required before sending an answer to Sarvam.")
        if len(earlier) >= 3:
            raise HTTPException(409, "Attempt limit reached")
        rubric = rubric_for(payload.concept_id, snapshot["module_id"])
        requirements = {label: {"examples": words} for label, words in rubric.items()}
        if snapshot["module_id"] == SITE["id"] and payload.concept_id == "B":
            requirements["सूचना देना"]["meaning"] = "Report the close call. If the speaker could mean reporting information about the person instead of the incident, ask what would be reported."
        if snapshot["module_id"] == SITE["id"] and payload.concept_id == "A":
            requirements["खतरा"]["meaning"] = "Describe the hazard, for example materials blocking a walkway. A blocked walkway is a valid hazard description."
            requirements["जगह"]["meaning"] = "Say where the hazard is or explicitly say you would report its location. A generic blocked walkway describes what happened without locating it."
        try:
            assessed, elapsed = semantic.evaluate(question, requirements, text,
                [item["confirmed_text"] for item in context], payload.output_language)
        except semantic.SemanticUnavailable as error:
            raise HTTPException(503, str(error)) from error
        evaluated = [item.model_dump() for item in assessed.concepts]
        evidence = [item.copy() for item in evaluated]
        if snapshot["module_id"] == SITE["id"] and payload.concept_id == "A":
            for item in evidence:
                if (item["concept"] == "जगह" and item["status"] == "supported"
                        and re.fullmatch(r"(?:the )?(?:blocked )?(?:walkway|path|रास्ता|रास्ते|रास्ते में)", tokens(item["quote"]))):
                    item.update(status="uncertain", turn=0, quote="")
        contradiction = any(
            item["status"] == "contradicted" for item in evidence
        )
        carried = False
        if assessed.intent == "answer" and not contradiction:
            for item in evidence:
                if item["status"] not in ("missing", "uncertain"):
                    continue
                for index, earlier_turn in reversed(list(enumerate(context, 1))):
                    supported = next((entry for entry in earlier_turn.get("concept_assessment", [])
                                      if entry["concept"] == item["concept"] and entry["status"] == "supported"
                                      and entry["turn"] == 0 and entry["quote"] in earlier_turn["confirmed_text"]), None)
                    if supported:
                        item.update(supported, turn=index)
                        carried = True
                        break
        matched = [item["concept"] for item in evidence if item["status"] == "supported"]
        missing = [item["concept"] for item in evidence if item["status"] != "supported"]
        guarded = contradiction or carried
        suggestion = ("uncertain" if assessed.intent != "answer" or contradiction else
                      "follow_up" if missing else "possible_understanding")
        result = {**result, "intent": assessed.intent, "suggestion": suggestion, "matched": matched,
                  "missing": missing, "contradiction": contradiction, "reason": assessed.reason,
                  "next_question": assessed.next_question, "spoken_feedback": assessed.spoken_feedback,
                  "assessment_provider": semantic.MODEL, "assessment_ms": elapsed,
                  "model_reason": assessed.reason, "model_intent": assessed.intent,
                  "context_attempt_numbers": [item["attempt_no"] for item in context],
                  "model_concept_assessment": evaluated, "concept_assessment": evidence}
        if guarded or result["intent"] == "answer":
            if guarded:
                result["reason"] = rule["reason"] if rule["suggestion"] != "possible_understanding" else "उत्तर की फिर से जाँच करें।"
            result = feedback(result, question, payload.output_language)
    result["next_caption"] = feedback(result, question, "en-IN")["next_question"]
    if result["intent"] == "answer" and len(earlier) >= 3:
        raise HTTPException(409, "Attempt limit reached")
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, session_id)
        if prior_turn(record):
            return record
        if record != snapshot:
            raise HTTPException(409, "The session changed. Refresh before retrying.")
        turn = {"concept_id": payload.concept_id, "confirmed": True,
                "confirmed_text": text, "asr_text": payload.asr_text, "provider": payload.provider,
                "assessment_mode": payload.assessment_mode, "output_language": payload.output_language,
                "idempotency_key": key, "created_at": now(), **result}
        if result["intent"] == "answer":
            turn["attempt_no"] = len(earlier) + 1
            record["attempts"].append(turn)
        else:
            record.setdefault("conversation_turns", []).append(turn)
        record["last_turn"] = turn
        return save(connection, record)


@router.post("/sessions/{session_id}/advance")
def advance(session_id: UUID, payload: Advance):
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, session_id)
        index = record["concept_index"]
        if record.get("dialogue") is not None or record["status"] != "question" or MODULES[record["module_id"]]["concepts"][index]["id"] != payload.concept_id:
            raise HTTPException(409, "This question is no longer active")
        if payload.skip:
            record["skipped"].append(payload.concept_id)
        elif not any(item["concept_id"] == payload.concept_id for item in record["attempts"]):
            raise HTTPException(409, "Confirm an answer or skip")
        record["concept_index"] += 1
        if record["concept_index"] == len(MODULES[record["module_id"]]["concepts"]):
            record["status"] = "pending_review"
        return save(connection, record)


@router.post("/sessions/{session_id}/reviews")
def review(session_id: UUID, payload: Review):
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, session_id)
        if record["status"] != "pending_review":
            raise HTTPException(409, "Session is not awaiting review")
        if payload.outcome == "follow_up" and not payload.note.strip():
            raise HTTPException(422, "Add a follow-up note")
        record["review"] = {"outcome": payload.outcome, "note": payload.note.strip(), "created_at": now()}
        record["status"] = "reviewed"
        return save(connection, record)


@router.delete("/sessions/{session_id}", status_code=204)
def delete(session_id: UUID):
    with db() as connection:
        scope, values = owner_filter()
        deleted = connection.execute("DELETE FROM training_sessions WHERE id=?" + scope,
                                     (str(session_id), *values))
        if public_demo.ENABLED and not deleted.rowcount:
            raise HTTPException(404, "Session not found")

# The conversation shares existing session storage and supervisor review.
class ConversationTurn(BaseModel):
    idempotency_key: UUID
    text: str = Field(default="", max_length=1000)
    action: Literal["open", "speak", "help", "end"]
    output_language: SpeechLocale = "hi-IN"


class ConversationSetup(Setup):
    provider_consent: Literal[True]
    worker_alias: str = Field(pattern=r"^[A-Z0-9][A-Z0-9-]{1,15}$")


@router.post("/conversations", status_code=201)
def create_conversation(payload: ConversationSetup):
    if not os.environ.get("SARVAM_API_KEY", "").strip():
        raise HTTPException(503, "Cloud conversation is unavailable. Open local practice.")
    if payload.module_id != SITE["id"]:
        raise HTTPException(422, "Conversation practice currently supports construction reporting")
    record = create(payload)
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, record["id"])
        if "dialogue" not in record:
            if record["status"] != "briefing":
                raise HTTPException(409, "Session key already used")
            record["dialogue"] = {"turns": [], "evidence": {}, "discussed": [], "provider_consent": True}
            return save(connection, record)
        return record


def learning_report(record, objectives):
    dialogue = record["dialogue"]
    evidence = dialogue["evidence"]
    questions = list(dict.fromkeys(turn["open_question"] for turn in dialogue["turns"] if turn["open_question"]))
    deferred = sum(turn["assessment_deferred"] for turn in dialogue["turns"])
    unverified_corrections = [turn["worker"] for turn in dialogue["turns"]
                              if turn["intent"] == "correction" and (turn["assessment_deferred"] or not any(item["status"] == "demonstrated" for item in turn["observations"]) )]
    remaining = [key for key in objectives if evidence.get(key, {}).get("status") != "demonstrated"]
    history = [{"concept": item["concept"], "quote": item["quote"]}
               for turn in dialogue["turns"] for item in turn["observations"] if item["status"] == "contradiction"]
    discussed = dialogue["discussed"]
    current_conflicts = [item for item in evidence.values() if item["status"] == "contradiction"]
    corrected = [item for item in history if evidence.get(item["concept"], {}).get("status") == "demonstrated"]
    return {
        "not_discussed": [goal for goal in ("A", "B", "C") if goal not in discussed],
        "uncertain": [key for key in remaining if key[0] in discussed],
        "corrected_misunderstandings": corrected,
        "worker_alias": record["worker_alias"], "module_id": record["module_id"],
        "objectives_discussed": dialogue["discussed"], "topics_taught": dialogue.get("taught", []),
        "objectives_deferred": dialogue.get("deferred", []), "evidence": evidence,
        "remaining": remaining, "unresolved_questions": questions,
        "contradictions": current_conflicts, "deferred_assessments": deferred,
        "unverified_corrections": unverified_corrections, "human_review_required": True,
        "follow_up": {"revisit": remaining, "answer_questions": questions,
                      "verify_conflicts": bool(current_conflicts), "verify_unscored_turns": bool(deferred)},
    }


@router.post("/conversations/{session_id}/turns")
def conversation_turn(session_id: UUID, payload: ConversationTurn):
    key = str(payload.idempotency_key)
    worker = payload.text.strip()
    if (payload.action == "speak") != bool(worker):
        raise HTTPException(422, "Provide speech text for an ordinary turn")
    with db() as connection:
        snapshot = get_record(connection, session_id)
    dialogue = snapshot.get("dialogue")
    if dialogue is None:
        raise HTTPException(404, "Conversation not found")

    def repeat(record):
        for turn in record["dialogue"]["turns"]:
            if turn["key"] == key:
                if (turn["worker"], turn["action"], turn["output_language"]) != (worker, payload.action, payload.output_language):
                    raise HTTPException(409, "Turn key already used")
                return {"turn": turn, "status": record["status"]}
        return None

    duplicate = repeat(snapshot)
    if duplicate:
        return duplicate
    if snapshot["status"] not in ("briefing", "question"):
        raise HTTPException(409, "Conversation already ended")
    if (payload.action == "open") != (not dialogue["turns"]) and payload.action != "end":
        raise HTTPException(409, "Start the conversation before speaking")
    selected = MODULES[snapshot["module_id"]]
    descriptions = (
        "Tell the supervisor about the walkway hazard", "Describe what makes the walkway hazardous",
        "Give a specific location or say what location detail you would report", "Tell the supervisor about the close call",
        "Report the near miss even when nobody was injured", "Ask the supervisor when the process is unclear",
        "Ask how to report the hazard",
    )
    labels = [f"{question['id']}/{label}" for question in selected["concepts"]
              for label in rubric_for(question["id"], selected["id"])]
    objectives = dict(zip(("A1","A2","A3","B1","B2","C1","C2"), labels))
    prompt_objectives = dict(zip(objectives, descriptions))
    english = payload.output_language == "en-IN"
    closing = ("Your practice record is ready for supervisor review." if english else
               "आपका अभ्यास रिकॉर्ड पर्यवेक्षक की समीक्षा के लिए तैयार है।")
    closing = REGIONAL.get(payload.output_language, {}).get("review", closing)
    if payload.action == "end" or len(dialogue["turns"]) >= public_demo.TURN_LIMIT - int(public_demo.ENABLED):
        turn = {"spoken": closing, "intent": "finish", "observations": [], "open_question": "",
                "assessment_deferred": False, "model_ms": None, "discussed": []}
    else:
        context = {
            "action": payload.action, "output_locale": payload.output_language,
            "topic": selected["title"], "reference": selected["concepts"],
            "objectives": prompt_objectives, "evidence": dialogue["evidence"],
            "focus": dialogue.get("focus", "A"), "objective": dialogue.get("objective"),
            "taught": dialogue.get("taught", []), "deferred": dialogue.get("deferred", []),
            "attempts": dialogue.get("learning_attempts", {}), "turn_number": len(dialogue["turns"]) + 1,
            "history": [{"worker": item["worker"], "instructor": item["spoken"], "locale": item.get("output_language")} for item in dialogue["turns"][-8:]],
        }
        try:
            turn = instructor.respond(context, worker, objectives)
        except semantic.SemanticUnavailable as error:
            raise HTTPException(503, str(error)) from error
    with db() as connection:
        connection.execute("BEGIN IMMEDIATE")
        record = get_record(connection, session_id)
        duplicate = repeat(record)
        if duplicate:
            return duplicate
        if snapshot != record:
            raise HTTPException(409, "Conversation changed. Reload before continuing.")
        dialogue = record["dialogue"]
        turn.update(key=key, action=payload.action, worker=worker, output_language=payload.output_language)
        dialogue["turns"].append(turn)
        dialogue["evidence"] = instructor.effective_evidence(
            dialogue["evidence"], turn["observations"], turn["intent"], len(dialogue["turns"])
        )
        dialogue["focus"] = turn.get("focus", dialogue.get("focus", "A"))
        for field, target in (("objective", "objective"), ("taught", "taught"), ("deferred", "deferred"), ("attempts", "learning_attempts")):
            if field in turn:
                dialogue[target] = turn[field]
        discussed = (["A"] if payload.action == "open" else []) + turn["discussed"]
        discussed += [item["concept"][0] for item in turn["observations"]]
        dialogue["discussed"] = list(dict.fromkeys([*dialogue["discussed"], *discussed]))
        if payload.action == "end" or len(dialogue["turns"]) >= public_demo.TURN_LIMIT + int(not public_demo.ENABLED) or turn["intent"] == "finish":
            record["status"] = "pending_review"
            record["learning_report"] = learning_report(record, objectives)
        if record["status"] != "pending_review":
            record["status"] = "question"
        save(connection, record)
        return {"turn": turn, "status": record["status"]}
