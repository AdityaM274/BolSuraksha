import { useEffect, useState } from "react";
import { request } from "./Conversation";

type Report = {
  objectives_discussed: string[]; evidence: Record<string,{status:string;quote:string;turn:number}>;
  remaining: string[]; unresolved_questions: string[]; contradictions: {concept:string;quote:string}[];
  not_discussed?: string[]; uncertain?: string[]; corrected_misunderstandings?: {concept:string;quote:string}[];
  deferred_assessments: number;
  unverified_corrections?: string[];
};
type Session = { id:string; worker_alias:string; status:string; created_at:string; learning_report?:Report; dialogue?:{turns:{worker:string;spoken:string}[]}; review?:{outcome:string;note:string} };
const names: Record<string,string> = {
  A:"Reporting a walkway hazard", B:"Reporting a close call", C:"Asking how to report",
  "A1":"Tell the supervisor", "A2":"Describe the hazard", "A3":"Describe the location",
  "B1":"Tell the supervisor", "B2":"Report the close call",
  "C1":"Ask the supervisor", "C2":"Clarify the reporting process",
};

export function LearningReports({ui}: {ui:"en" | "hi"}) {
  const t = (en:string, hi:string) => ui === "hi" ? hi : en;
  const stamp = (value:string) => new Date(value).toLocaleString(ui === "hi" ? "hi-IN" : "en-IN",
    {dateStyle:"medium",timeStyle:"short"});
  const [records,setRecords] = useState<Session[]>([]);
  const [selected,setSelected] = useState("");
  const [note,setNote] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<Session[]>("sessions",controller.signal).then(items => {
      const reports = items.filter(item => item.learning_report);
      setRecords(reports);
      setSelected(reports[0]?.id ?? "");
    }).catch(() => { if (!controller.signal.aborted) setError("Learning reports could not load."); });
    return () => controller.abort();
  }, []);
  const record = records.find(item => item.id === selected);
  const report = record?.learning_report;
  async function review(outcome: string) {
    if (!record) return;
    setBusy(true);
    setError("");
    try {
      const updated = await request<Session>("sessions/" + record.id + "/reviews", undefined, {outcome,note});
      setRecords(list => list.map(item => item.id === updated.id ? updated : item));
      setNote("");
    } catch (error) { setError(error instanceof Error ? error.message : "Review could not save."); }
    finally { setBusy(false); }
  }
  return <section className="learning-report">
    <h2>{t("Learning reports","अभ्यास रिपोर्ट")}</h2>
    {error && <p role="alert">{error}</p>}
    <p>Conversation drafts require supervisor review. This report cannot certify competence.</p>
    {records.length === 0 ? <p>No completed conversations yet.</p> :
      <label>{t("Worker session","कर्मचारी सत्र")} <select value={selected} onChange={event => {setSelected(event.target.value);setNote("");setError("");}}>
        {records.map(item => <option key={item.id} value={item.id}>{item.worker_alias} · {stamp(item.created_at)} · {item.id.slice(0,8)}</option>)}
      </select></label>}
    {record && report && <>
      <h3>{record.worker_alias} · {t("Construction reporting practice","निर्माण स्थल अभ्यास")}</h3>
      <p>{stamp(record.created_at)}</p>
      <p role="status">{record.review ? "Supervisor decision saved · " + (record.review.outcome === "follow_up" ? "Follow-up needed" : "Reviewed") : "Awaiting supervisor review"}</p>
      <h4>{t("Objectives discussed","चर्चा किए गए विषय")}</h4>
      <p>{report.objectives_discussed.map(key => names[key] ?? key).join(", ") || "None recorded"}</p>
      <h4>{t("Demonstrated with evidence","सबूत के साथ समझ")}</h4>
      {Object.entries(report.evidence).filter(([, item]) => item.status === "demonstrated").length ? <ul>
        {Object.entries(report.evidence).filter(([, item]) => item.status === "demonstrated").map(([key,item]) =>
          <li key={key}>{names[key] ?? key} · “{item.quote}”</li>)}
      </ul> : <p>No verified evidence yet.</p>}
      <h4>{t("Not yet discussed","अभी चर्चा नहीं हुई")}</h4>
      <p>{(report.not_discussed ?? ["A","B","C"].filter(key => !report.objectives_discussed.includes(key))).map(key => names[key] ?? key).join(", ") || "—"}</p>
      <h4>{t("Still uncertain or incomplete","अभी स्पष्ट नहीं या अधूरा")}</h4>
      <p>{(report.uncertain ?? report.remaining.filter(key => report.objectives_discussed.includes(key[0]))).map(key => names[key] ?? key).join(", ") || "—"}</p>
      {!!report.corrected_misunderstandings?.length && <>
        <h4>{t("Corrected misunderstandings","सुधारी गई गलतफ़हमियाँ")}</h4>
        <ul>{report.corrected_misunderstandings.map((item,index) =>
          <li key={index}>{names[item.concept] ?? item.concept} · “{item.quote}” → “{report.evidence[item.concept]?.quote}”</li>)}</ul>
      </>}
      <h4>{t("Recommended follow-up","अगले सुझाए गए कदम")}</h4>
      <p>{report.remaining.length ? "Revisit " + report.remaining.map(key => names[key] ?? key).join(", ") + "." : "Review the evidence with the worker."}</p>
      {report.unresolved_questions.length > 0 && <><h4>{t("Unresolved workplace questions","कार्यस्थल के अनसुलझे सवाल")}</h4>
        <ul>{report.unresolved_questions.map(question => <li key={question}>{question}</li>)}</ul></>}
      <ul>{Object.entries(report.evidence).filter(([, item]) => item.status === "uncertain").map(([key,item]) =>
        <li key={key}>Uncertain evidence for {names[key] ?? key} · “{item.quote}”</li>)}
        {report.contradictions.map((item,index) => <li key={index}>Check contradiction about {names[item.concept] ?? item.concept} · “{item.quote}”</li>)}
      </ul>
      {!!report.unverified_corrections?.length && <><p>Verify these corrections with the worker.</p>
        <ul>{report.unverified_corrections.map((text, index) => <li key={index}>{text}</li>)}</ul></>}
      {record.dialogue && <details><summary>{t("Conversation transcript","बातचीत का पाठ")}</summary>
        <ol>{record.dialogue.turns.map((turn, index) => <li key={index}>
          {turn.worker && <p><strong>Worker</strong> · {turn.worker}</p>}
          <p><strong>Instructor</strong> · {turn.spoken}</p>
        </li>)}</ol>
      </details>}
      {report.deferred_assessments > 0 && <p>Verify {report.deferred_assessments} turn(s) with unvalidated evidence.</p>}
      {record.review ? record.review.note && <p>{record.review.note}</p> : <>
        <label>{t("Supervisor note","पर्यवेक्षक का नोट")} <textarea maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></label>
        <button disabled={busy} onClick={() => void review("reviewed")}>{t("Save review","समीक्षा सहेजें")}</button>
        <button disabled={busy || !note.trim()} onClick={() => void review("follow_up")}>{t("Request follow-up","आगे की जाँच माँगें")}</button>
      </>}
    </>}
  </section>;
}
