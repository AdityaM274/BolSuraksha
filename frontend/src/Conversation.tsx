import { useEffect, useRef, useState } from "react";

export type Locale = "hi-IN" | "en-IN" | "mr-IN" | "bn-IN";
const deferredNotice: Record<Locale, string> = {
  "hi-IN":" इस हिस्से को आपका पर्यवेक्षक देखेगा।",
  "en-IN":" I will leave part of that for your supervisor to review.",
  "mr-IN":" हा भाग तुमचे पर्यवेक्षक तपासतील.",
  "bn-IN":" এই অংশটি আপনার তত্ত্বাবধায়ক পর্যালোচনা করবেন।",
};
type Action = "open" | "speak" | "help" | "end";
type Stage = "Ready" | "Permission" | "Listening" | "Detected" | "Sending" | "Local recognition" | "Thinking" | "Speaking" | "Paused" | "Error" | "Finished";
type Turn = { spoken: string; model_ms: number | null; assessment_deferred: boolean };
type Result = { status: string; turn: Turn };
type Work = (signal: AbortSignal) => Promise<void>;
const DEFAULT_SILENCE = 2000;

export async function request<T>(path: string, signal?: AbortSignal, data?: unknown, method = "POST"): Promise<T> {
  const timeout = AbortSignal.timeout(14_000);
  const response = await fetch("/api/" + path, {
    method: data === undefined ? "GET" : method,
    headers: data === undefined ? {} : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(error => {
    if (signal?.aborted) throw error;
    throw new SpeechFailure(timeout.aborted ? "provider_timeout" : "provider_network", true);
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    const structured = result?.error ?? result?.detail;
    if (typeof structured?.code === "string") {
      throw new SpeechFailure(structured.code, structured.retryable === true, structured.code === "demo_rate_limit" ? 15000 : 0);
    }
    throw new SpeechFailure(response.status >= 500 ? "provider_upstream" : "request_failed", response.status >= 500);
  }
  return response.json();
}

class SpeechFailure extends Error {
  constructor(readonly code: string, readonly retryable: boolean, readonly waitMs = 0) { super(code); }
}

async function speech(call: string, signal: AbortSignal, data: BodyInit, contentType: string) {
  const localRecognition = call.startsWith("transcribe?") && new URLSearchParams(call.split("?")[1]).get("provider") === "local";
  const deadline = AbortSignal.timeout(localRecognition ? 60_000 : 29_000);
  let response: Response;
  try {
    response = await fetch("/api/speech/" + call, {
      method: "POST", body: data, signal: AbortSignal.any([signal, deadline]),
      headers: { "Content-Type": contentType },
    });
  } catch (error) {
    if (deadline.aborted && !signal.aborted) throw new SpeechFailure(localRecognition ? "local_timeout" : "provider_timeout", true);
    throw error;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const code = body?.error?.code ?? (response.status === 422 ? "no_speech" : "speech_failed");
    const retryable = body?.error?.retryable ?? response.status >= 500;
    const wait = response.headers.get("Retry-After");
    if (call.startsWith("transcribe")) {
      const item = { requestId: body?.error?.request_id ?? "", code, timestamp:new Date().toISOString() };
      try { sessionStorage.setItem("bolsuraksha.lastSpeechFailure", JSON.stringify(item)); } catch { /* optional diagnostics */ }
    }
    throw new SpeechFailure(code, retryable, wait && /^\d+$/.test(wait) ? Number(wait) * 1000 : response.status === 429 ? 5000 : 0);
  }
  return response;
}

function release(stream: MediaStream) {
  stream.getTracks().forEach(track => track.stop());
}

export function Conversation({ input, output, ui, silenceMs = DEFAULT_SILENCE, sensitivity = 0.012, localAvailable, publicDemo, onClose }: {
  input: Locale; output: Locale; ui: "en" | "hi"; silenceMs?: number; sensitivity?: number; localAvailable?: boolean; publicDemo?: boolean; onClose: () => void;
}) {
  const t = (en: string, hi: string) => ui === "hi" ? hi : en;
  const statusNames = { Ready:"तैयार", Permission:"माइक्रोफ़ोन की अनुमति", Listening:"सुन रहा है", Detected:"आवाज़ मिल रही है", Sending:"रिकॉर्डिंग भेज रहा है", "Local recognition":"स्थानीय पहचान चल रही है", Thinking:"जवाब तैयार हो रहा है",
    Speaking:"बोल रहा है", Paused:"रुका हुआ", Error:"दिक्कत", Finished:"अभ्यास पूरा" };
  const [stage, setStage] = useState<Stage>("Ready");
  const [consent, setConsent] = useState(false);
  const [alias, setAlias] = useState(publicDemo ? "DEMO" : "");
  const [fallback, setFallback] = useState<Work>();
  const [canRetry, setCanRetry] = useState(true);
  const [retryUntil, setRetryUntil] = useState(0);
  const retryCount = useRef(0);
  const [playbackPaused, setPlaybackPaused] = useState(false);
  const resumeAudio = useRef<(() => void) | undefined>(undefined);
  const localFallback = useRef<Work | undefined>(undefined);
  const ready = /^[A-Z0-9][A-Z0-9-]{1,15}$/.test(alias);
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState(0);
  const [typed, setTyped] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [closing, setClosing] = useState(false);
  const allowPlayback = useRef(true);
  const keyboard = useRef(false);
  const [timing, setTiming] = useState<number>();
  const session = useRef("");
  const initialKey = useRef("");
  const operation = useRef<AbortController | null>(null);
  const resumeWork = useRef<Work | undefined>(undefined);
  const finishCapture = useRef<(() => void) | undefined>(undefined);
  const lastSpoken = useRef("");
  const lastSpokenLocale = useRef(output);
  const previousInput = useRef(input);
  const currentLanguage = useRef({ input, output });
  currentLanguage.current = { input, output };

  useEffect(() => {
    function onLeave() {
      operation.current?.abort();
      setLevel(0);
      setStage(previous => previous === "Ready" || previous === "Finished" ? previous : "Paused");
    }
    window.addEventListener("pagehide", onLeave);
    function onVisibility() { if (document.hidden) onLeave(); }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      operation.current?.abort();
      window.removeEventListener("pagehide", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [retryUntil]);

  useEffect(() => {
    if (input === previousInput.current) return;
    previousInput.current = input;
    if (stage === "Permission" && !session.current) return;
    if (stage === "Listening" || stage === "Detected" || stage === "Permission") run(listen);
  }, [input]);

  function explanation(error: unknown) {
    const code = error instanceof SpeechFailure ? error.code : error instanceof Error ? error.message : "";
    const messages: Record<string,[string,string]> = {
      mic_denied:["Allow microphone access in your browser, or start with the keyboard.","ब्राउज़र में माइक्रोफ़ोन की अनुमति दें या लिखकर शुरू करें।"],
      mic_unavailable:["Microphone access is unavailable. Check browser permissions or use the keyboard.","माइक्रोफ़ोन उपलब्ध नहीं है। ब्राउज़र की अनुमति जाँचें या लिखकर जवाब दें।"],
      mic_secure:["Microphone access needs localhost or a secure connection.","माइक्रोफ़ोन के लिए localhost या सुरक्षित कनेक्शन चाहिए।"],
      mic_format:["This browser cannot record audio here. Use the keyboard.","यह ब्राउज़र यहाँ ऑडियो रिकॉर्ड नहीं कर सकता। लिखकर जवाब दें।"],
      mic_stopped:["Recording stopped unexpectedly. Try speaking again.","रिकॉर्डिंग बीच में रुकी। फिर से बोलें।"],
      playback:["Playback was interrupted. Resume to hear the instructor.","ऑडियो बीच में रुका। फिर शुरू करके प्रशिक्षक को सुनें।"],
      no_speech:["I couldn’t hear clear speech. Try speaking again.","आवाज़ साफ़ नहीं सुनाई दी। फिर से बोलें।"],
      provider_rate_limit:["Speech recognition is busy. Retry when the button becomes available.","आवाज़ पहचानने की सेवा व्यस्त है। बटन उपलब्ध होने पर फिर कोशिश करें।"],
      demo_rate_limit:["Too many requests. Pause briefly before retrying.","बहुत अधिक अनुरोध हैं। थोड़ी देर रुककर फिर कोशिश करें।"],
      speech_busy:["Speech recognition is busy. Retry shortly.","आवाज़ पहचानने की सेवा व्यस्त है। थोड़ी देर में फिर कोशिश करें।"],
      provider_auth:["Online speech recognition is unavailable. Try local recognition for this recording.","ऑनलाइन आवाज़ पहचान उपलब्ध नहीं है। इस रिकॉर्डिंग के लिए स्थानीय पहचान आज़माएँ।"],
      provider_audio_rejected:["This recording couldn’t be read. Try speaking again.","यह रिकॉर्डिंग पढ़ी नहीं जा सकी। फिर से बोलें।"],
      provider_network:["Couldn’t reach speech recognition. Retry this recording.","आवाज़ पहचानने की सेवा से संपर्क नहीं हुआ। यही रिकॉर्डिंग फिर भेजें।"],
      provider_upstream:["The speech service is temporarily unavailable. Retry this recording.","आवाज़ सेवा अस्थायी रूप से उपलब्ध नहीं है। यही रिकॉर्डिंग फिर भेजें।"],
      provider_response_invalid:["The speech service returned an unreadable result. Use local recognition or speak again.","आवाज़ सेवा का जवाब पढ़ा नहीं जा सका। स्थानीय पहचान चुनें या फिर बोलें।"],
      local_timeout:["Local recognition took too long. Retry this recording or speak again.","स्थानीय पहचान में देर हुई। यही रिकॉर्डिंग फिर भेजें या फिर बोलें।"],
      provider_timeout:["Speech recognition took too long. You can retry this recording.","आवाज़ पहचानने में देर हुई। यही रिकॉर्डिंग फिर भेज सकते हैं।"],
      speech_failed:["Speech service unavailable. Retry this step.","आवाज़ सेवा उपलब्ध नहीं है। इस चरण को फिर आज़माएँ।"],
    };
    if (publicDemo && (code === "provider_auth" || code === "provider_response_invalid"))
      return t("Online speech recognition is unavailable. You can continue with the keyboard.", "ऑनलाइन आवाज़ पहचान उपलब्ध नहीं है। आप लिखकर जारी रख सकते हैं।");
    if (code === "demo_capacity")
      return t("The public demo has used its speech allowance. You can end and save this session.", "सार्वजनिक डेमो की उपयोग सीमा पूरी हुई। बाद में कोशिश करें।");
    if (code === "demo_credits")
      return t("The online speech service is unavailable. Try again later.", "ऑनलाइन आवाज़ सेवा उपलब्ध नहीं है। बाद में कोशिश करें।");
    const pair = messages[code];
    if (pair) return t(...pair);
    return t("This step didn’t finish. Use the recovery options below.", "यह चरण पूरा नहीं हुआ। नीचे दिए विकल्पों से आगे बढ़ें।");
  }

  function run(work: Work, retry = false) {
    retryCount.current = retry ? retryCount.current + 1 : 0;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setMessage("");
    setFallback(undefined);
    setCanRetry(true);
    setRetryUntil(0);
    void execute(work, controller.signal).catch(error => {
      if (controller.signal.aborted) return;
      setLevel(0);
      const blocked = error instanceof SpeechFailure && !error.retryable;
      setStage("Error");
      setCanRetry(!blocked && retryCount.current < 2);
      setClosing(false);
      const availableFallback = localFallback.current;
      setFallback(() => availableFallback);
      if (error instanceof SpeechFailure && error.waitMs) setRetryUntil(Date.now() + error.waitMs);
      const regional = currentLanguage.current.input === "mr-IN" || currentLanguage.current.input === "bn-IN";
      setMessage(!publicDemo && regional && error instanceof SpeechFailure && error.code === "provider_auth"
        ? t("Online recognition is unavailable for this language. If you switch to local practice, use Hindi or English.","इस भाषा की ऑनलाइन पहचान उपलब्ध नहीं है। स्थानीय अभ्यास में हिंदी या अंग्रेज़ी चुनें।")
        : explanation(error));
      localFallback.current = undefined;
    });
  }

  async function execute(work: Work, signal: AbortSignal) {
    signal.throwIfAborted();
    resumeWork.current = work;
    await work(signal);
  }

  async function play(text: string, signal: AbortSignal, locale: Locale, started?: number) {
    setStage("Thinking");
    const response = await speech("synthesize", signal, JSON.stringify({ text, locale, provider:"sarvam" }), "application/json");
    const wav = await response.blob();
    signal.throwIfAborted();
    const url = URL.createObjectURL(wav);
    const audio = new Audio(url);
    try {
      await new Promise<void>((resolve, reject) => {
        const watchdog = window.setTimeout(() => fail("playback"), 55_000);
        function clean() {
          window.clearTimeout(watchdog);
          signal.removeEventListener("abort", abort);
          resumeAudio.current = undefined;
          setPlaybackPaused(false);
          audio.onended = audio.onerror = audio.onpause = audio.onplaying = null;
        }
        function fail(message: string) { clean(); reject(new Error(message)); }
        function abort() { clean(); reject(signal.reason); }
        audio.onended = () => { clean(); resolve(); };
        audio.onplaying = () => {
          setPlaybackPaused(false);
          if (started !== undefined) setTiming(Math.round(performance.now() - started));
          setStage("Speaking");
        };
        audio.onerror = () => fail("playback");
        audio.onpause = () => {
          if (audio.ended) return;
          window.clearTimeout(watchdog);
          setPlaybackPaused(true);
          setStage("Paused");
          resumeAudio.current = () => { void audio.play().catch(() => fail("playback")); };
        };
        signal.addEventListener("abort", abort, { once:true });
        void audio.play().catch(() => fail("playback"));
      });
    } finally {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    }
  }

  function playback(text: string, locale: Locale, finished = false, started?: number): Work {
    return async signal => {
      lastSpoken.current = text;
      lastSpokenLocale.current = locale;
      if (finished) {
        try { if (allowPlayback.current) await play(text, signal, locale); }
        catch { if (signal.aborted) return; }
        setStage("Finished");
        setMessage(t("Your draft is ready for review.","अभ्यास का मसौदा समीक्षा के लिए तैयार है।"));
        return;
      }
      await play(text, signal, locale, started);
      setMessage("");
      if (keyboard.current) {
        setStage("Paused");
        resumeWork.current = listen;
      } else await execute(listen, signal);
    };
  }

  function send(action: Action, text = "", started?: number): Work {
    const body = { action, text, idempotency_key:crypto.randomUUID(), output_language:currentLanguage.current.output };
    return async signal => {
      if (action === "end") setClosing(true);
      setStage("Thinking");
      const result = await request<Result>("conversations/" + session.current + "/turns", signal, body);
      signal.throwIfAborted();
      if (result.status === "pending_review") {
        setClosing(true);
        setMessage(t("Practice saved for supervisor review.", "अभ्यास पर्यवेक्षक की समीक्षा के लिए सहेज लिया गया।"));
        setStage("Finished");
        return;
      }
      const spoken = result.turn.assessment_deferred
        ? result.turn.spoken + deferredNotice[body.output_language]
        : result.turn.spoken;
      await execute(playback(spoken, body.output_language, false, started), signal);
    };
  }

  function transcribe(blob: Blob, type: string, locale: Locale, started: number, provider = "sarvam"): Work {
    let failures = 0;
    return async signal => {
      setStage(provider === "local" ? "Local recognition" : "Sending");
      localFallback.current = provider === "sarvam" && localAvailable && (locale === "hi-IN" || locale === "en-IN") ? transcribe(blob, type, locale, started, "local") : undefined;
      let response: Response;
      try {
        response = await speech("transcribe?provider=" + provider + "&locale=" + locale, signal, blob, type);
      } catch (error) {
        failures += 1;
        if (failures >= 3) throw new SpeechFailure(error instanceof SpeechFailure ? error.code : "speech_failed", false);
        throw error;
      }
      const result: {text:string} = await response.json();
      localFallback.current = undefined;
      await execute(send("speak", result.text, started), signal);
    };
  }

  async function listen(signal: AbortSignal) {
    localFallback.current = undefined;
    setStage("Permission");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio:{ echoCancellation:true, noiseSuppression:true, channelCount:1 } });
    } catch {
      throw new Error("mic_unavailable");
    }
    if (signal.aborted) { release(stream); signal.throwIfAborted(); }
    const releaseOnAbort = () => release(stream);
    signal.addEventListener("abort", releaseOnAbort, { once:true });
    let audio: AudioContext | undefined;
    let recorder: MediaRecorder | undefined;
    let captured: { blob:Blob; stoppedAt:number; capped:boolean } | undefined;
    const locale = currentLanguage.current.input;
    try {
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      await audio.resume();
      signal.throwIfAborted();
      const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find(value => MediaRecorder.isTypeSupported(value));
      if (!type) throw new Error("mic_format");
      const active = new MediaRecorder(stream, { mimeType:type });
      recorder = active;
      const samples = new Float32Array(analyser.fftSize);
      setStage("Listening");
      captured = await new Promise((resolve, reject) => {
        let frame = 0;
        let speechAt = 0;
        let aboveThreshold = 0;
        let lastVoice = 0;
        let stoppedAt = 0;
        const start = performance.now();
        const chunks: Blob[] = [];
        function clean() {
          cancelAnimationFrame(frame);
          signal.removeEventListener("abort", abort);
          finishCapture.current = undefined;
          active.ondataavailable = active.onstop = active.onerror = null;
          release(stream);
          if (active.state !== "inactive") active.stop();
        }
        function abort() { clean(); reject(signal.reason); }
        function finish() {
          cancelAnimationFrame(frame);
          stoppedAt = performance.now();
          if (active.state !== "inactive") active.stop();
        }
        active.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        active.onstop = () => {
          clean();
          resolve(speechAt && chunks.length ? { blob:new Blob(chunks,{type}), stoppedAt:lastVoice || stoppedAt, capped:stoppedAt-start >= 19_000 } : undefined);
        };
        active.onerror = () => { clean(); reject(new Error("mic_stopped")); };
        signal.addEventListener("abort", abort, { once:true });
        finishCapture.current = finish;
        function meter(now: number) {
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + value*value, 0) / samples.length);
          setLevel(Math.min(1, rms * 12));
          if (rms > sensitivity) {
            aboveThreshold ||= now;
            if (speechAt || now - aboveThreshold >= 90) {
              if (!speechAt) setStage("Detected");
              speechAt ||= aboveThreshold;
              lastVoice = now;
            }
          } else aboveThreshold = 0;
          if ((speechAt && now - speechAt > 350 && now - lastVoice >= silenceMs)
              || now - start >= (speechAt ? 19_000 : 14_000)) finish();
          else frame = requestAnimationFrame(meter);
        }
        try { active.start(); frame = requestAnimationFrame(meter); }
        catch (error) { clean(); reject(error); }
      });
    } finally {
      signal.removeEventListener("abort", releaseOnAbort);
      release(stream);
      if (recorder && recorder.state !== "inactive") recorder.stop();
      if (audio && audio.state !== "closed") void audio.close();
      setLevel(0);
    }
    signal.throwIfAborted();
    if (!captured) {
      setStage("Paused");
      setMessage(t("I didn’t hear anything. Choose Resume when you’re ready.","कुछ सुनाई नहीं दिया। तैयार होने पर फिर शुरू करें।"));
      return;
    }
    if (captured.capped) setMessage(t("Recording limit reached. Sending what I heard.","रिकॉर्डिंग की समय सीमा पूरी हुई। जो सुनाई दिया, उसे भेज रहा हूँ।"));
    await execute(transcribe(captured.blob, captured.blob.type.split(";")[0], locale, captured.stoppedAt), signal);
  }

  async function start(signal: AbortSignal) {
    setStage("Permission");
    if (!session.current) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("mic_secure");
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio:true }); }
      catch { throw new Error("mic_denied"); }
      release(stream);
      signal.throwIfAborted();
    }
    await openSession(signal);
  }

  async function openSession(signal: AbortSignal) {
    const record = await request<{id:string}>("conversations", signal, {
      worker_alias:alias, module_id:"site-reporting", consent:true,
      provider_consent:true, idempotency_key:initialKey.current,
    });
    session.current = record.id;
    await execute(send("open"), signal);
  }

  function stop() {
    operation.current?.abort();
    setLevel(0);
    setStage("Paused");
  }

  function revoke() {
    operation.current?.abort();
    resumeWork.current = undefined;
    localFallback.current = undefined;
    setFallback(undefined);
    allowPlayback.current = false;
    setConsent(false);
    setMessage(t("Microphone off. End the session to save progress.","माइक्रोफ़ोन बंद है। प्रगति सहेजने के लिए बातचीत खत्म करें।"));
    setStage(session.current ? "Paused" : "Ready");
  }

  return <section className="conversation" aria-label="Training conversation">
    {stage === "Ready" || (!session.current && stage === "Error") ? <>
      <h2>{t("Practice reporting a hazard","खतरे की सूचना देने का अभ्यास")}</h2>
      <p>{t("Speak naturally in a short conversation about a construction site. Your supervisor gets a draft learning record.","निर्माण स्थल के बारे में अपने शब्दों में बात करें। आपके पर्यवेक्षक को अभ्यास का मसौदा मिलेगा।")}</p>
      <form onSubmit={event => {
        event.preventDefault();
        if (!consent || !ready) return;
        initialKey.current ||= crypto.randomUUID();
        keyboard.current = false;
        run(start);
      }}>
        <label>{t("Worker code","अभ्यास कोड")} <input value={alias} placeholder="W123" required maxLength={16} onChange={event => { initialKey.current = ""; setAlias(event.target.value.trim().toUpperCase()); }} /></label>
        <label className="consent"><input type="checkbox" checked={consent} onChange={event => { allowPlayback.current = event.target.checked; setConsent(event.target.checked); }} />
          {publicDemo
            ? t("I agree to send audio and text to Sarvam and save a temporary transcript in this demo for supervisor review.", "मैं ऑडियो और पाठ Sarvam को भेजने और पर्यवेक्षक की समीक्षा के लिए इस डेमो में अस्थायी प्रतिलेख रखने की अनुमति देता हूँ।")
            : t("I agree to use the microphone, send audio and conversation text to Sarvam, and save the transcript here for supervisor review.","मैं माइक्रोफ़ोन का उपयोग करने, ऑडियो और बातचीत का संदर्भ Sarvam को भेजने और समीक्षा के लिए बातचीत का पाठ इस कंप्यूटर पर रखने की अनुमति देता हूँ।")}</label>
        {(!ready || !consent) && <small>{!ready ? t("Enter your worker ID (2–16 letters, numbers or dashes).","अपना पहचान कोड डालें (2–16 अक्षर, अंक या डैश)।") : t("Give consent to start.","शुरू करने के लिए अनुमति दें।")}</small>}
        <button className="conversation-primary" disabled={!consent || !ready}>{t("Start conversation","बातचीत शुरू करें")}</button>
        <button type="button" disabled={!consent || !ready} onClick={() => {
          initialKey.current ||= crypto.randomUUID();
          keyboard.current = true;
          setShowManual(true);
          run(openSession);
        }}>{t("Start with keyboard","लिखकर शुरू करें")}</button>
      </form>
    </> : <>
      <div className={"voice-orb " + stage.toLowerCase()} style={{ boxShadow:(stage === "Listening" || stage === "Detected") ? `0 0 0 ${8 + 26*level}px #197b693b` : undefined }} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="54" height="54" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6"/></svg>
      </div>
      <strong className="conversation-state" role="status">{ui === "hi" ? statusNames[stage] : stage}</strong>
      {stage === "Listening" && <p>{t("Speak when you’re ready. A short pause sends your answer.","तैयार हों तो बोलें। थोड़ी देर रुकने पर जवाब भेजा जाएगा।")}</p>}
      {stage === "Permission" && <p>{t("Checking microphone access…","माइक्रोफ़ोन की अनुमति जाँच रहा हूँ…")}</p>}
      {stage === "Detected" && <p>{t("Speech detected. Keep talking or pause to send.","आवाज़ सुनाई दे रही है। बोलते रहें या भेजने के लिए रुकें।")}</p>}
      {stage === "Local recognition" && <p>{t("Recognizing this recording on this device. This can take up to a minute.","इस डिवाइस पर रिकॉर्डिंग की पहचान हो रही है। इसमें एक मिनट तक लग सकता है।")}</p>}
      {stage === "Sending" && <p>{t("Sending your recording…","रिकॉर्डिंग भेज रहा हूँ…")}</p>}
      {lastSpoken.current && <p className="instructor-caption" lang={lastSpokenLocale.current.slice(0,2)}>{lastSpoken.current}</p>}
      {stage === "Thinking" && <p>{t("Preparing the next response…","अगला जवाब तैयार हो रहा है…")}</p>}
      {stage === "Finished" && <button onClick={onClose}>{t("View learning record","अभ्यास का रिकॉर्ड देखें")}</button>}
      {stage !== "Finished" && <div className="training-actions">
        {stage === "Paused" || stage === "Error" ? <button disabled={(!consent && !closing) || !canRetry || !!retryUntil} onClick={() => { if (playbackPaused) { resumeAudio.current?.(); return; } keyboard.current = false; run(resumeWork.current ?? listen, stage === "Error"); }}>{stage === "Error" ? t("Retry","फिर कोशिश करें") : t("Resume","फिर शुरू करें")}</button>
          : <button onClick={stop}>{t("Pause","रोकें")}</button>}
        {stage === "Error" && !canRetry && consent && !closing && <button onClick={() => run(listen)}>{t("Speak again","फिर बोलें")}</button>}
        {stage === "Error" && fallback && consent && <button onClick={() => run(fallback)}>{t("Recognize this recording locally","इस रिकॉर्डिंग की स्थानीय पहचान करें")}</button>}
        <button disabled={!lastSpoken.current || !consent || closing} onClick={() => run(playback(lastSpoken.current, lastSpokenLocale.current))}>{t("Repeat","फिर सुनें")}</button>
        <button disabled={!session.current || !consent || closing} onClick={() => run(send("help"))}>{t("Help","मदद")}</button>
        <button disabled={!session.current || closing} onClick={() => run(send("end"))}>{t("End conversation","बातचीत खत्म करें")}</button>
      </div>}
      {stage === "Error" && fallback && <p>{t("Local recognition uses this same recording. The instructor still uses the online service.","स्थानीय पहचान में यही रिकॉर्डिंग इस्तेमाल होगी। प्रशिक्षक अब भी ऑनलाइन सेवा इस्तेमाल करेगा।")}</p>}
      {stage !== "Finished" && <details open={showManual} onToggle={event => setShowManual(event.currentTarget.open)}>
        <summary>{t("Keyboard and microphone controls","लिखने और माइक्रोफ़ोन के विकल्प")}</summary>
        <button disabled={stage !== "Listening" && stage !== "Detected"} onClick={() => finishCapture.current?.()}>{t("Send recording now","रिकॉर्डिंग अभी भेजें")}</button>
        <form onSubmit={event => {
          event.preventDefault();
          if (typed.trim() && consent && session.current && !closing) { run(send("speak",typed.trim())); setTyped(""); }
        }}>
          <label>{t("Your message","आपका संदेश")} <input maxLength={1000} value={typed} onChange={event => setTyped(event.target.value)} /></label>
          <button disabled={!typed.trim() || !consent || !session.current || closing}>{t("Send message","संदेश भेजें")}</button>
        </form>
        <button disabled={!consent} onClick={revoke}>{t("Withdraw microphone and provider consent","माइक्रोफ़ोन और Sarvam की अनुमति वापस लें")}</button>
      </details>}
      {timing !== undefined && <output className="conversation-timing" aria-hidden="true" data-metric="speech-to-playback-ms">{timing}</output>}
    </>}
    {!!message && <p role={stage === "Error" ? "alert" : "status"}>{message}</p>}
  </section>;
}
