import { confirmation, isStart } from "./commands";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Text = (hindi: string, english: string) => string;
type Concept = { id: string; question: string; briefing: string; question_en?: string; briefing_en?: string };
type Module = { id: string; title: string; title_en?: string; notice: string; concepts: Concept[] };
type Attempt = { intent?: string; matched?: string[]; spoken_feedback?: string; next_question?: string; next_caption?: string; assessment_provider?: string; output_language?: string; concept_id: string; attempt_no: number; confirmed_text: string; asr_text?: string | null; suggestion: string; reason: string; missing: string[] };
type Session = {
  dialogue?: unknown;
  id: string; module_id: string; worker_alias: string; module_version: number; concept_index: number;
  created_at: string; status: "briefing" | "question" | "pending_review" | "reviewed";
  attempts: Attempt[]; last_turn?: Attempt; skipped: string[]; review: { outcome: string; note: string } | null;
};
export type SpeechProps = {
  prompt: string; caption?: string; scope?: string; speakVersion?: number; onTranscript?: (text: string, provider: "sarvam" | "faster-whisper") => void;
};

const captions: Record<string, {question: string; briefing: string}> = {
  A: {question: "Who will you meet before the exercise, and where?", briefing: "Meet the trainer at the blue desk before the exercise."},
  B: {question: "What will you do if a practice sign is damaged?", briefing: "Tell the trainer about the damaged practice sign."},
  C: {question: "What will you do with the practice card after the exercise?", briefing: "Return the practice card to the trainer after the exercise."},
};
const labels: Record<string, string> = {
  possible_understanding: "संभावित समझ", follow_up: "फिर से समझाएँ", uncertain: "उत्तर अस्पष्ट",
  briefing: "परिचय", question: "अभ्यास चल रहा है", pending_review: "समीक्षा बाकी", reviewed: "समीक्षा पूरी",
};

async function api<T>(path: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch("/api" + path, {
    method, headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(path.endsWith("/attempts") ? 16_000 : 10_000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw Object.assign(new Error(data?.error?.message || (typeof data?.detail === "string" ? data.detail : "Could not save the change. Try again.")), { status: response.status });
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function Training({ speech, t, listenFirst, remoteSpeech, semanticAvailable, outputLanguage }: {
  speech: (props: SpeechProps) => ReactNode; t: Text; listenFirst: boolean; remoteSpeech: boolean;
  semanticAvailable: boolean; outputLanguage: "hi-IN" | "en-IN";
}) {
  const label = (key: string) => t(labels[key], ({
    possible_understanding: "Possible understanding", follow_up: "Explain again",
    uncertain: "Answer unclear", briefing: "Briefing", question: "In progress",
    pending_review: "Awaiting review", reviewed: "Reviewed",
  } as Record<string,string>)[key] ?? key);
  const reason = (item: Attempt) => t(item.reason, item.suggestion === "possible_understanding"
    ? "The answer included the expected points." : item.suggestion === "follow_up"
      ? "A required detail was missing." : "The answer was unclear, contradictory or unrelated.");
  const point = (text: string) => t(text, ({"प्रशिक्षक":"trainer","नीली मेज":"blue desk","सूचना देना":"report it","अभ्यास कार्ड":"practice card","पर्यवेक्षक":"supervisor","खतरा":"what the hazard is","जगह":"where the hazard is","पूछना":"ask","कार्ड लौटाना":"return the card"} as Record<string,string>)[text] ?? text);
  const [modules, setModules] = useState<Module[]>([]);
  const [selected, setSelected] = useState("site-reporting");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState<Session>();
  const [setup, setSetup] = useState(false);
  const [consent, setConsent] = useState(false);
  const [readyToCreate, setReadyToCreate] = useState(false);
  const [alias, setAlias] = useState("W001");
  const [answer, setAnswer] = useState("");
  const [provider, setProvider] = useState<"sarvam" | "faster-whisper">("faster-whisper");
  const [original, setOriginal] = useState("");
  const [reading, setReading] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [semanticConsent, setSemanticConsent] = useState(false);
  const [assessmentFailed, setAssessmentFailed] = useState(false);
  const [feedbackTurn, setFeedbackTurn] = useState<Attempt>();
  const [note, setNote] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(false);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [speakVersion, setSpeakVersion] = useState(0);
  const createKey = useRef(crypto.randomUUID());
  const attemptKey = useRef(crypto.randomUUID());

  const module = modules.find(item => item.id === (active?.module_id ?? selected));

  function apply(record: Session) {
    setActive(record);
    localStorage.setItem("bolsuraksha.active", record.id);
    setSessions(items => [record, ...items.filter(item => item.id !== record.id)]);
  }

  useEffect(() => {
    void Promise.all([api<Module[]>("/modules"), api<Session[]>("/sessions")])
      .then(([content, records]) => {
        setModules(content);
        const local = records.filter(item => !item.dialogue);
        setSessions(local);
        setActive(local.find(item => item.id === localStorage.getItem("bolsuraksha.active")));
      }).catch(() => setMessage(t("सत्र लोड नहीं हुए। पृष्ठ फिर से खोलें।", "Sessions could not load. Refresh the page.")));
  }, []);

  useEffect(() => { heading.current?.focus(); }, [setup, readyToCreate, active?.id, active?.status, active?.concept_index]);

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try { await work(); }
    catch (error) { setMessage(error instanceof Error ? error.message : t("फिर कोशिश करें।", "Try again.")); }
    finally { lock.current = false; setBusy(false); }
  }

  function resetAnswer() {
    setAnswer("");
    setOriginal("");
    setReading(false);
    setReplaying(false);
    setAssessmentFailed(false);
    setFeedbackTurn(undefined);
    attemptKey.current = crypto.randomUUID();
  }

  function home() {
    setActive(undefined);
    setSetup(false);
    setSemanticConsent(false);
    setDeleting(false);
    setNote("");
    setFollowUp(false);
    setMessage("");
    resetAnswer();
    localStorage.removeItem("bolsuraksha.active");
  }

  function create() {
    void run(async () => {
      const record = await api<Session>("/sessions", "POST", { worker_alias: alias, module_id: selected, consent, idempotency_key: createKey.current });
      apply(record);
      setSetup(false);
    });
  }

  const concept = active && module?.concepts[active.concept_index];
  const attempts = active?.attempts.filter(item => item.concept_id === concept?.id) ?? [];
  const latest = attempts.at(-1);

  function saveAnswer(useLocal = false) {
    if (!active || !concept || !answer.trim()) return;
    const enhanced = !useLocal && semanticAvailable && semanticConsent;
    void run(async () => {
      try {
        const saved = await api<Session>("/sessions/" + active.id + "/attempts", "POST", {
          concept_id: concept.id, confirmed_text: answer, asr_text: original || null, confirmed: true,
          provider: original === answer ? provider : "assisted", idempotency_key: attemptKey.current,
          assessment_mode: enhanced ? "semantic" : "local", transcript_consent: enhanced,
          output_language: outputLanguage,
        });
        apply(saved);
        resetAnswer();
        setFeedbackTurn(saved.last_turn);
        setSpeakVersion(value => value + 1);
      } catch (error) {
        if (enhanced) setAssessmentFailed(true);
        throw error;
      }
    });
  }

  function onInput(text: string, source: "sarvam" | "faster-whisper") {
    const command = text.trim().toLowerCase().replace(/[।!?.,]+$/g, "");
    if (["दोहराएँ", "दोहराएं", "फिर सुनाएं", "repeat"].includes(command)) {
      setFeedbackTurn(undefined); setReading(false); setReplaying(false);
      setSpeakVersion(value => value + 1); return;
    }
    if (!answer && ["आगे बढ़ें", "अगला सवाल", "next"].includes(command) && latest) {
      advance(false); return;
    }
    if (["सवाल छोड़ें", "सवाल छोड़ दो", "skip"].includes(command)) {
      advance(true); return;
    }
    if (!answer) {
      if (confirmation(text) !== undefined) {
        setMessage(t("पहले सवाल का जवाब बोलें।", "Speak your answer first.")); return;
      }
      setFeedbackTurn(undefined);
      setProvider(source);
      setOriginal(text.slice(0, 500));
      setAnswer(text.slice(0, 500));
      setReading(true);
      setReplaying(false);
      return;
    }
    const confirmed = confirmation(text);
    if (confirmed === true) saveAnswer();
    else if (confirmed === false || ["let me correct that", "जवाब सुधारना है"].includes(command)) resetAnswer();
    else setMessage(t("पुष्टि के लिए ‘हाँ’ या ‘नहीं’ बोलें, या बटन दबाएँ।", "Say haan (yes) or nahin (no), or use the buttons."));
  }

  function advance(skip: boolean) {
    if (!active || !concept) return;
    void run(async () => {
      apply(await api<Session>("/sessions/" + active.id + "/advance", "POST", { concept_id: concept.id, skip }));
      resetAnswer();
    });
  }

  return (
    <section className="training" aria-labelledby="training-heading">
      <h2 id="training-heading" tabIndex={-1} ref={heading}>{t(active?.status === "question" ? "बोलकर सीखें" : "पर्यवेक्षक", active?.status === "question" ? "Worker practice" : "Supervisor workspace")}</h2>
      {message && <p role="alert">{message}</p>}
      {active && <p><strong>{active.worker_alias}</strong> · {t("हिंदी","Hindi speech")} · {label(active.status)}</p>}
      {!active && !setup && <>
        <button disabled={!module} onClick={() => {
          setSetup(true); setConsent(false); setReadyToCreate(false); createKey.current = crypto.randomUUID();
        }} className="voice-start">{t("बोलकर अभ्यास शुरू करें", "Start a training session")}</button>
        <h3>{t("सहेजे गए अभ्यास", "Saved sessions")}</h3>
        <p>{sessions.filter(item => item.status === "pending_review").length} {t("समीक्षा बाकी","awaiting review")}</p>
        {sessions.length === 0 && <p>{t("अभी कोई अभ्यास सहेजा नहीं गया है।", "No sessions saved yet.")}</p>}
        <ul>{sessions.map(record => <li key={record.id}><button onClick={() => apply(record)}>
          {record.worker_alias} · {label(record.status)} · {new Date(record.created_at).toLocaleString("hi-IN")}
        </button></li>)}</ul>
      </>}
      {setup && module && <>
        <h3>{t(module.title, module.title_en ?? "Practice orientation · blue desk")}</h3>
        <label>{t("अभ्यास चुनें","Training module")}
          <select value={selected} disabled={readyToCreate} onChange={event => setSelected(event.target.value)}>
            {modules.map(item => <option key={item.id} value={item.id}>{t(item.title, item.title_en ?? "Practice orientation · blue desk")}</option>)}
          </select>
        </label>
        <label htmlFor="worker-alias">{t("अभ्यास कोड", "Worker code")}</label>
        <input id="worker-alias" value={alias} maxLength={7} onChange={event => setAlias(event.target.value.toUpperCase())} />
        <label className="consent"><input type="checkbox" checked={consent}
          onChange={event => { setConsent(event.target.checked); setReadyToCreate(false); }} />
          {t("मैं माइक्रोफ़ोन और पुष्टि किए गए जवाबों को इस कंप्यूटर पर सहेजने की अनुमति देता/देती हूँ। ऑडियो सहेजा नहीं जाता।", "I consent to microphone use and saving my confirmed answers on this computer. Raw audio is not saved.")}
        </label>
        {remoteSpeech && <p>{t("आवाज़ और पढ़ा जाने वाला पाठ Sarvam को भेजा जाएगा।","With enhanced speech, recordings and spoken text are sent to Sarvam.")}</p>}
        {consent && !readyToCreate && <>
          <p>{t("“अभ्यास शुरू करें” बोलें, या अभ्यास चुनें।", "Say “Abhyaas shuru karein” or choose the practice module below.")}</p>
          {speech({ scope: "setup-command", prompt: "", onTranscript: text => {
            if (isStart(text)) {
              setMessage(""); setReadyToCreate(true);
            }
            else setMessage(t("आदेश समझ नहीं आया। ‘अभ्यास शुरू करें’ बोलें या अभ्यास चुनें।", "Start command was unclear. Say Abhyaas shuru karein or choose the practice module."));
          } })}
          <button onClick={() => setReadyToCreate(true)}>{t("अभ्यास चुनें", "Choose practice module")}</button>
        </>}
        {readyToCreate && <>
          <p>{t("चुना गया अभ्यास","Selected module")} · {t(module.title, module.title_en ?? "Practice orientation · blue desk")} · {t("हिंदी","Hindi speech")}</p>
          {speech({ scope: "setup-confirm", caption: "Start the Hindi practice? Say haan (yes) or nahin (no).", prompt: "हिंदी में अभ्यास शुरू करें? हाँ या नहीं बोलें।",
            onTranscript: !busy && /^W\d{3,6}$/.test(alias) ? text => {
              const confirmed = confirmation(text);
              if (confirmed === true) create();
              else if (confirmed === false) setReadyToCreate(false);
              else setMessage(t("पुष्टि के लिए ‘हाँ’ या ‘नहीं’ बोलें।", "Say haan (yes) or nahin (no)."));
            } : undefined,
          })}
          <button disabled={busy || !/^W\d{3,6}$/.test(alias)} onClick={create}>{t("पुष्टि करें और शुरू करें", "Confirm and start")}</button>
        </>}
      </>}
      {active?.status === "briefing" && module && <>
        <h3>{t(module.title, module.title_en ?? "Practice orientation · blue desk")}</h3>
        {speech({ scope: "briefing", speakVersion, caption: "This is a fictional exercise and does not authorize work. " + module.concepts.map(item => (item.briefing_en ?? captions[item.id]?.briefing)).join(" "), prompt: [module.notice, ...module.concepts.map(item => item.briefing), "सवाल के लिए शुरू करें बोलें।"].join(" "),
          onTranscript: !busy ? text => {
            const cmd = text.replace(/[।!?.,]+$/g, "").trim();
            if (["शुरू करें", "सवाल शुरू करें", "आगे बढ़ें", "start questions", "start", "next"].includes(cmd)) {
              void run(async () => apply(await api("/sessions/" + active.id, "PATCH")));
            } else if (["दोहराएं", "दोहराएँ", "फिर सुनाएं", "repeat"].includes(cmd)) {
              setSpeakVersion(value => value + 1);
            } else setMessage(t("‘सवाल शुरू करें’ या ‘दोहराएँ’ बोलें, या बटन दबाएँ।", "Say Sawaal shuru karein or Dohraayein, or use a button."));
          } : undefined })}
        <button disabled={busy} onClick={() => void run(async () => apply(await api("/sessions/" + active.id, "PATCH")))}>{t("सवाल शुरू करें", "Start questions")}</button>
      </>}
      {active?.status === "question" && concept && <>
        <h3>{t("सवाल","Question")} {active.concept_index + 1} / {module?.concepts.length}</h3>
        <p>{t("जवाब के प्रयास","Attempts")} {attempts.length} / 3</p>
        {attempts.length >= 3 && <p role="status">{t("तीन प्रयास पूरे हुए। आगे बढ़ें या सवाल छोड़ें।", "Three attempts used. Continue or skip this question.")}</p>}
        <p><strong>{t(concept.question, concept.question_en ?? captions[concept.id]?.question)}</strong></p>
        {semanticAvailable && <details>
          <summary>{t("जवाब जाँचने की सेटिंग", "Assessment settings")}</summary>
          <label className="consent"><input type="checkbox" checked={semanticConsent} disabled={busy}
            onChange={event => setSemanticConsent(event.target.checked)} />
            {t("पुष्टि किया जवाब और इसी सवाल के पिछले जवाब Sarvam को भेजने की अनुमति दें।",
              "Allow Sarvam to assess confirmed answers using this question, its rubric and your earlier answers to it.")}
          </label>
        </details>}
        <p role="status">{busy ? t("जवाब जाँचा जा रहा है…", "Checking your confirmed response…")
          : answer ? t("सही सुना तो हाँ बोलें।", "If I heard you correctly, say haan. Say nahin to try again.")
          : feedbackTurn?.intent === "answer" ? t("जवाब सहेजा गया।", "Answer saved.")
          : feedbackTurn ? t("यह प्रयास में नहीं गिना गया।", "This did not use an attempt.")
          : t("सुनें और अपना जवाब बोलें।", "Listen, then tap to give your answer or ask for clarification.")}</p>
        {speech({ scope: concept.id, speakVersion,
          caption: reading && answer ? "Listen to your answer. Say haan if it is correct."
            : replaying ? (concept.briefing_en ?? captions[concept.id]?.briefing)
            : feedbackTurn?.output_language === "en-IN" ? feedbackTurn.spoken_feedback
            : feedbackTurn ? feedbackTurn.next_caption || "Listen to the feedback. Then speak or choose Next question."
            : (concept.question_en ?? captions[concept.id]?.question),
          prompt: reading && answer ? "मैंने सुना। " + answer + "। सही है तो हाँ बोलें।"
            : replaying ? concept.briefing
            : feedbackTurn?.output_language === "hi-IN" ? feedbackTurn.spoken_feedback ?? concept.question
            : concept.question,
          onTranscript: !busy ? (attempts.length < 3 ? onInput : text => {
            const command = text.replace(/[।!?.,]+$/g, "").trim();
            if (["आगे बढ़ें", "अगला सवाल"].includes(command)) advance(false);
            else if (["सवाल छोड़ें", "सवाल छोड़ दो"].includes(command)) advance(true);
            else setMessage(t("‘आगे बढ़ें’ या ‘सवाल छोड़ें’ बोलें।", "Say Aage badhein or Sawaal chhodein."));
          }) : undefined })}
        {attempts.length < 3 && <>
          <details open={!listenFirst}><summary>{t("जवाब का पाठ","Read or edit transcript")}</summary>
          <label htmlFor="confirmed-answer">{t("अपना जवाब जाँचें या सुधारें", "Check or edit your answer")}</label>
          <textarea id="confirmed-answer" maxLength={500} value={answer}
            onChange={event => { setAnswer(event.target.value); setReading(false); }} />
          </details>
          <div className="training-actions">
            <button disabled={!answer.trim()} onClick={() => { setReplaying(false); setReading(value => !value); }}>{reading ? t("सवाल दिखाएँ", "Show question") : t("जवाब सुनने के लिए चुनें", "Hear my answer")}</button>
            <button disabled={busy || !answer.trim()} onClick={() => saveAnswer()}>{t("जवाब की पुष्टि करें", "Confirm answer")}</button>
            <button disabled={!answer} onClick={resetAnswer}>{t("जवाब हटाएँ", "Clear answer")}</button>
          </div>
        </>}
        {assessmentFailed && answer && <button disabled={busy} onClick={() => saveAnswer(true)}>
          {t("स्थानीय नियमों से जाँचें","Use local assessment for this answer")}
        </button>}
        {latest && <div className="feedback" role="status">
          <strong>{label(latest.suggestion)}</strong><p>{reason(latest)} {t("समीक्षा ज़रूरी है।","Supervisor review is required.")}</p>
          {!!latest.matched?.length && <p>{t("समझे हुए बिंदु","Covered")} · {latest.matched.map(point).join(", ")}</p>}
          {latest.missing.length > 0 && <p>{t("छूटा","Missing")} · {latest.missing.map(point).join(", ")}</p>}
          {latest.suggestion !== "possible_understanding" && <button onClick={() => { setReading(false); setReplaying(value => !value); }}>{replaying ? t("सवाल पर लौटें", "Back to question") : t("समझाने वाला पाठ चुनें", "Replay explanation")}</button>}
        </div>}
        <div className="training-actions">
          {latest && <button disabled={busy} onClick={() => advance(false)}>{t("आगे बढ़ें", "Next question")}</button>}
          <button disabled={busy} onClick={() => advance(true)}>{t("सवाल छोड़ें", "Skip question")}</button>
        </div>
      </>}
      {(active?.status === "pending_review" || active?.status === "reviewed") && module && <>
        <h3>{t("पर्यवेक्षक समीक्षा", "Supervisor review")}</h3>
        <p>{t("मॉड्यूल संस्करण","Module version")} {active.module_version} · {t("यह अभ्यास काम की अनुमति नहीं देता।","This exercise does not authorize work.")}</p>
        {module.concepts.map(item => <div key={item.id} className="feedback">
          <strong>{t(item.question, (item.question_en ?? captions[item.id]?.question) ?? item.question)}</strong>
          {active.skipped.includes(item.id) && <p>{t("छोड़ा गया — समीक्षा ज़रूरी है।", "Skipped — supervisor review required.")}</p>}
          <ol>{active.attempts.filter(attempt => attempt.concept_id === item.id).map(attempt =>
            <li key={attempt.attempt_no}>{attempt.confirmed_text} · {label(attempt.suggestion)} · {reason(attempt)}{attempt.asr_text && attempt.asr_text !== attempt.confirmed_text && <small> · {t("मशीन ने सुना","Raw recognition")} · {attempt.asr_text}</small>}</li>)}</ol>
        </div>)}
        {active.review ? <p>{t("पर्यवेक्षक का निर्णय","Supervisor decision")} · {active.review.outcome === "follow_up" ? t("आगे चर्चा करें","Needs follow-up") : t("समीक्षा पूरी","Reviewed")} {active.review.note}</p> : <>
          <label htmlFor="review-note">{t("समीक्षा टिप्पणी", "Review note")}</label>
          <textarea id="review-note" maxLength={500} value={note} onChange={event => setNote(event.target.value)} />
          <label className="consent"><input type="checkbox" checked={followUp} onChange={event => setFollowUp(event.target.checked)} />{t("आगे चर्चा करें", "Needs follow-up")}</label>
          <button disabled={busy || (followUp && !note.trim())} onClick={() => void run(async () => {
            apply(await api("/sessions/" + active.id + "/reviews", "POST", { note, outcome: followUp ? "follow_up" : "reviewed" }));
          })}>{t("समीक्षा सहेजें", "Save review")}</button>
        </>}
      </>}
      {(active || setup) && <div className="training-actions">
        <button disabled={busy} onClick={home}>{t("मुख्य पृष्ठ", "Back to sessions")}</button>
        {active && !deleting && <button disabled={busy} onClick={() => setDeleting(true)}>{t("अभ्यास हटाएँ", "Delete session")}</button>}
        {active && deleting && <>
          <button disabled={busy} onClick={() => void run(async () => {
            await api("/sessions/" + active.id, "DELETE");
            setSessions(items => items.filter(item => item.id !== active.id));
            home();
          })}>{t("हटाने की पुष्टि करें", "Confirm deletion")}</button>
          <button onClick={() => setDeleting(false)}>{t("रद्द करें", "Cancel")}</button>
        </>}
      </div>}
    </section>
  );
}
