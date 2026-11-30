import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { Training, type SpeechProps } from "./Training";
import { Conversation, type Locale } from "./Conversation";
import { LearningReports } from "./LearningReports";

type Capabilities = {
  mode?: "local" | "public_demo";
  asr_available: boolean;
  tts_available: boolean;
  model_status: string;
  voice_locales: string[];
  sarvam_configured: boolean;
  conversation_locales?: Locale[];
};
type Capture = { recorder: MediaRecorder; stream: MediaStream; timer: number; meter?: AudioContext; frame?: number };
type Activity = "idle" | "permission" | "recording" | "transcribing" | "synthesizing";

type Language = "hi-IN" | "en-IN";
type Provider = "local" | "sarvam";
type Preferences = { ui: "en" | "hi"; input: Language; output: Language; provider: Provider; transcript: "native" | "listen" };
const defaults: Preferences = {ui:"en", input:"hi-IN", output:"hi-IN", provider:"local", transcript:"native"};
function readPreferences(): Preferences {
  try { return {...defaults, ...JSON.parse(localStorage.getItem("bolsuraksha.preferences") || "{}")}; }
  catch { return defaults; }
}
class SpeechError extends Error {
  constructor(readonly code: string) { super(code); }
}

async function post(path: string, body: BodyInit, contentType: string, request: AbortController) {
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]);
  const options = { method: "POST", headers: { "Content-Type": contentType }, body, signal };
  let response = await fetch("/api/speech/" + path, options);
  for (let retry = 0; path === "synthesize" && response.status === 429 && retry < 10; retry++) {
    await response.body?.cancel();
    await new Promise(resolve => window.setTimeout(resolve, 900));
    signal.throwIfAborted();
    response = await fetch("/api/speech/" + path, options);
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new SpeechError(result?.error?.code ?? "speech_failed");
  }
  return response;
}

function SpeechLab({ prompt, caption, onTranscript, speakVersion, scope, capabilities, readinessError, prefs }: SpeechProps & {capabilities: Capabilities | null; readinessError: boolean; prefs: Preferences}) {
  const t = (hi: string, en: string) => prefs.ui === "en" ? en : hi;
  const textToSpeak = prefs.output === "en-IN" ? caption || "" : prompt;
  const asrReady = prefs.provider === "sarvam" ? capabilities?.sarvam_configured : capabilities?.asr_available;
  const ttsReady = prefs.provider === "sarvam" ? capabilities?.sarvam_configured : capabilities?.voice_locales?.includes(prefs.output);
  const [comparison, setComparison] = useState<Record<string, unknown> | null>(null);
  const [lastClip, setLastClip] = useState<{blob: Blob; mime: string; locale: Language; provider: Provider} | null>(null);
  const [retained, setRetained] = useState<{blob: Blob; mime: string; locale: Language} | null>(null);
  const [diagnostics, setDiagnostics] = useState<Record<string, unknown> | null>(null);
  const [localPlayback, setLocalPlayback] = useState(false);
  function speechMessage(error: unknown, enhanced: boolean) {
    const code = error instanceof SpeechError ? error.code : "";
    if (code === "no_speech" || code === "unclear_speech") return t("आवाज़ साफ़ नहीं सुनाई दी। फिर बोलें।", "I couldn’t hear that clearly. Try again.");
    if (code === "speech_busy") return t("कुछ देर बाद फिर कोशिश करें।", "Speech is busy. Try again shortly.");
    if (enhanced) return t("उन्नत आवाज़ सेवा उपलब्ध नहीं है।", "Enhanced speech failed. You can retry on this computer.");
    return t("आवाज़ सेवा उपलब्ध नहीं है।", "Speech failed. Try again.");
  }
  const [level, setLevel] = useState(0);
  const [slow, setSlow] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [activity, setActivity] = useState<Activity>("idle");
  const [message, setMessage] = useState("");
  const transcriptHandler = useRef(onTranscript);
  transcriptHandler.current = onTranscript;

  const [audioUrl, setAudioUrl] = useState("");
  const capture = useRef<Capture | null>(null);
  const operation = useRef<AbortController | null>(null);
  const playbackRequest = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const currentUrl = useRef("");

  function release(recording: Capture) {
    window.clearTimeout(recording.timer);
    cancelAnimationFrame(recording.frame ?? 0);
    if (recording.meter && recording.meter.state !== "closed") void recording.meter.close().catch(() => {});
    recording.stream.getTracks().forEach(track => track.stop());
  }

  function clearAudio() {
    audio.current?.pause();
    setPlaying(false);
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = "";
  }

  function stopRecording() {
    const recording = capture.current;
    if (recording?.recorder.state === "recording") recording.recorder.stop();
  }

  useEffect(() => {
    function cleanUp() {
      operation.current?.abort();
      operation.current = null;
      const recording = capture.current;
      capture.current = null;
      if (recording) release(recording);
      clearAudio();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") stopRecording();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", cleanUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pagehide", cleanUp);
      cleanUp();
    };
  }, []);

  function discardRecording() {
    operation.current?.abort();
    operation.current = null;
    const recording = capture.current;
    capture.current = null;
    if (recording) {
      if (recording.recorder.state === "recording") recording.recorder.stop();
      release(recording);
    }
    setActivity("idle");
    setMessage(t("रिकॉर्डिंग हटाई गई।", "Recording discarded."));
  }

  async function record() {
    if (operation.current || playing) return;
    setRetained(null);
    setLastClip(null);
    setComparison(null);
    setDiagnostics(null);
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessage(t("रिकॉर्डिंग के लिए Chrome या Edge में localhost या HTTPS खोलें।", "Open this app in Chrome or Edge on localhost or HTTPS to record."));
      return;
    }
    clearAudio();
    setAudioUrl("");

    setMessage("");
    setActivity("permission");
    const request = new AbortController();
    operation.current = request;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      } });
      if (request.signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("Unsupported recording format");
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      const recording: Capture = { recorder, stream, timer: 0 };
      setLevel(0);
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        release(recording);
        capture.current = null;
        operation.current = null;
        request.abort();
        setActivity("idle");
        setMessage(t("रिकॉर्डिंग अचानक रुकी। फिर कोशिश करें।", "Recording stopped unexpectedly. Try again."));
      };
      recorder.onstop = async () => {
        release(recording);
        if (request.signal.aborted) return;
        capture.current = null;
        void recognize(new Blob(chunks), mimeType, request, prefs.provider, prefs.input);
      };
      recorder.start();
      capture.current = recording;
      recording.timer = window.setTimeout(stopRecording, 20_000);
      setActivity("recording");
      if (window.AudioContext) {
        try {
          const context = new AudioContext();
          recording.meter = context;
          const analyser = context.createAnalyser();
          context.createMediaStreamSource(stream).connect(analyser);
          const values = new Float32Array(analyser.fftSize);
          const measure = () => {
            if (capture.current !== recording) return;
            analyser.getFloatTimeDomainData(values);
            const rms = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
            setLevel(Math.min(1, rms * 6));
            recording.frame = requestAnimationFrame(measure);
          };
          measure();
        } catch { /* Recording works when a level meter is unavailable. */ }
      }
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      if (request.signal.aborted) return;
      operation.current = null;
      setActivity("idle");
      const denied = error instanceof DOMException && error.name === "NotAllowedError";
      setMessage(denied
        ? t("माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र में अनुमति दें या जवाब लिखें।", "Microphone permission was denied. Allow it in the browser, or type an answer.")
        : t("माइक्रोफ़ोन शुरू नहीं हुआ। उपकरण जाँचें और फिर कोशिश करें।", "Could not start the microphone. Check the input device and try again."));
    }
  }

  async function recognize(blob: Blob, mime: string, request: AbortController, provider: Provider, locale: Language) {
    setActivity("transcribing");
    setRetained(null);
    try {
      const endpoint = "transcribe?provider=" + provider + "&locale=" + locale;
      const response = await post(endpoint, blob, mime, request);
      const result = await response.json();
      if (request.signal.aborted) return;
      transcriptHandler.current?.(result.text, result.provider);
      setMessage(t("जवाब तैयार है। समय ", "Transcript ready in ") + (result.processing_ms / 1000).toFixed(1) + t(" सेकंड।"," seconds."));
      if (scope === "provider-check") setLastClip({blob, mime, locale, provider});
      setDiagnostics(result.audio ? { ...result.audio, processing_ms: result.processing_ms, text: result.text, provider: result.provider } : null);
    } catch (error) {
      if (!request.signal.aborted) {
        const code = error instanceof SpeechError ? error.code : "";
        if (provider === "sarvam" && !["no_speech","unclear_speech","invalid_audio","audio_too_long","audio_too_large"].includes(code)) {
          setRetained({blob, mime, locale});
        }
        setMessage(speechMessage(error, provider === "sarvam"));
      }
    } finally {
      if (!request.signal.aborted) {
        operation.current = null;
        setActivity("idle");
      }
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      clearAudio();
      setAudioUrl("");
      if (textToSpeak && ttsReady && !operation.current) void preparePlayback();
    }, 0);
    return () => {
      window.clearTimeout(timeout);
      if (operation.current && playbackRequest.current === operation.current) {
        operation.current.abort();
        operation.current = null;
        setActivity("idle");
      }
      clearAudio();
    };
  }, [textToSpeak, speakVersion, ttsReady, prefs.provider, prefs.output]);

  useEffect(() => {
    if (!audioUrl || !audio.current) return;
    audio.current.playbackRate = slow ? 0.8 : 1;
  }, [audioUrl, slow]);

  useEffect(() => {
    if (audioUrl) void audio.current?.play().catch(() => setMessage(t("सुनने के लिए प्ले दबाएँ।", "Press Play to listen.")));
  }, [audioUrl]);

  async function preparePlayback(provider: Provider = prefs.provider) {
    if (operation.current) return;
    clearAudio();
    setAudioUrl("");
    const request = new AbortController();
    operation.current = request;
    setMessage("");
    playbackRequest.current = request;
    setLocalPlayback(false);
    setActivity("synthesizing");
    try {
      const response = await post("synthesize", JSON.stringify({ text: textToSpeak, locale: prefs.output, provider }), "application/json", request);
      const bytes = await response.blob();
      if (request.signal.aborted) return;
      currentUrl.current = URL.createObjectURL(bytes);
      setAudioUrl(currentUrl.current);
      setMessage("");
    } catch (error) {
      if (!request.signal.aborted) { setMessage(speechMessage(error, provider === "sarvam")); setLocalPlayback(provider === "sarvam"); }
    } finally {
      if (!request.signal.aborted) {
        operation.current = null;
        setActivity("idle");
      }
    }
  }

  async function compare() {
    if (!lastClip || operation.current) return;
    const other = lastClip.provider === "local" ? "sarvam" : "local";
    const request = new AbortController();
    operation.current = request;
    setActivity("transcribing");
    try {
      const response = await post("transcribe?provider=" + other + "&locale=" + lastClip.locale,
        lastClip.blob, lastClip.mime, request);
      const result = await response.json();
      if (!request.signal.aborted) setComparison(result);
    } catch (error) {
      if (!request.signal.aborted) setMessage(speechMessage(error, other === "sarvam"));
    } finally {
      if (!request.signal.aborted) {
        operation.current = null;
        setActivity("idle");
      }
    }
  }

  const activityText = {
    idle: "", permission: t("माइक्रोफ़ोन की अनुमति की प्रतीक्षा…", "Waiting for microphone permission…"),
    recording: t("सुन रहा है। बोलने के बाद रिकॉर्डिंग रोकें।", "Listening. Stop when you finish speaking."),
    transcribing: t("आपका जवाब लिखा जा रहा है…", "Transcribing your answer…"), synthesizing: t("ऑडियो तैयार हो रहा है…", "Preparing audio…"),
  }[activity];

  return (
    <>
      {prompt && <p className="spoken-prompt">{t(prompt, caption || prompt)}</p>}
      {onTranscript && <p id={"recording-notice-" + scope}>{prefs.input === "hi-IN" ? t("हिंदी में बोलें।", "Speak Hindi.") : t("अंग्रेज़ी में बोलें।","Speak English.")} {t("अधिकतम 20 सेकंड।","Up to 20 seconds.")}</p>}
      {(onTranscript || activity === "recording") && (activity === "recording" ? (
        <div className="recording-actions">
          <button className="mic listening" style={{ boxShadow: "0 0 0 " + Math.round(4 + level * 14) + "px #197b6944" }} autoFocus type="button" onClick={stopRecording}>{t("रिकॉर्डिंग रोकें","Stop recording")}</button>
          <button type="button" onClick={discardRecording}>{t("रद्द करें","Cancel")}</button>
        </div>
      ) : (
        <button className="mic" type="button" aria-describedby={"recording-notice-" + scope} disabled={activity !== "idle" || readinessError || playing || !asrReady} onClick={record}>{t("रिकॉर्डिंग शुरू करें","Tap to speak")}</button>
      ))}
      <p role="status">{activityText || message}</p>
      {prompt && <div className="training-actions">
        <button type="button" disabled={activity !== "idle" || readinessError || !ttsReady}
          onClick={() => {
            if (!audio.current || !audioUrl) void preparePlayback();
            else if (playing) audio.current.pause();
            else void audio.current.play().catch(() => setMessage(t("सुनने के लिए फिर से प्ले दबाएँ।", "Press Play to try again.")));
          }}>{playing ? t("रोकें","Pause") : t("सुनें","Play")}</button>
        <button type="button" disabled={!audioUrl || activity !== "idle"} onClick={() => {
          if (!audio.current) return;
          audio.current.currentTime = 0;
          void audio.current.play().catch(() => setMessage(t("सुनने के लिए प्ले दबाएँ।", "Press Play to listen.")));
        }}>{t("दोहराएँ","Repeat")}</button>
        <button type="button" aria-pressed={slow} onClick={() => setSlow(!slow)}>{t("धीमा 0.8×","Slower 0.8×")}</button>
      </div>}
      {retained && capabilities?.asr_available && <button type="button" disabled={activity !== "idle"} onClick={() => {
        const request = new AbortController();
        operation.current = request;
        void recognize(retained.blob, retained.mime, request, "local", retained.locale);
      }}>{t("इसी रिकॉर्डिंग को स्थानीय रूप से फिर जाँचें","Retry same recording locally")}</button>}
      {localPlayback && capabilities?.voice_locales?.includes(prefs.output) &&
        <button type="button" onClick={() => void preparePlayback("local")}>{t("स्थानीय ऑडियो सुनें","Use local playback")}</button>}
      {scope === "provider-check" && lastClip && capabilities?.sarvam_configured && capabilities.asr_available &&
        <button type="button" disabled={activity !== "idle"} onClick={() => void compare()}>
          {lastClip.provider === "local" ? "Send this test clip to Sarvam for comparison" : "Compare this test clip locally"}
        </button>}
      {comparison && <pre>{JSON.stringify(comparison, null, 2)}</pre>}
      {diagnostics && <details open={scope === "provider-check"}><summary>{t("रिकॉर्डिंग विवरण","Recording details")}</summary>
        <pre>{JSON.stringify(diagnostics, null, 2)}</pre></details>}
      {audioUrl && <audio ref={audio} controls src={audioUrl} aria-label={t("ऑडियो","Spoken audio")}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />}

    </>
  );
}

function App() {
  const [prefs, setPrefs] = useState(readPreferences);
  const [regionalInput, setRegionalInput] = useState<Locale>();
  const [regionalOutput, setRegionalOutput] = useState<Locale>();
  const [providerCheck, setProviderCheck] = useState(false);
  const [speechFailure, setSpeechFailure] = useState("");
  function toggleSpeechDiagnostics() {
    setProviderCheck(value => !value);
    setShowReports(false);
    try { setSpeechFailure(sessionStorage.getItem("bolsuraksha.lastSpeechFailure") ?? ""); } catch { setSpeechFailure(""); }
  }
  const [showReports, setShowReports] = useState(false);
  const [localPractice, setLocalPractice] = useState(false);
  const [sensitivity, setSensitivity] = useState(0.012);
  const [silenceMs, setSilenceMs] = useState(() => localStorage.getItem("bolsuraksha.silence") === "2500" ? 2500 : 2000);
  const t = (hi: string, en: string) => prefs.ui === "en" ? en : hi;
  useEffect(() => {
    localStorage.setItem("bolsuraksha.preferences", JSON.stringify(prefs));
    document.documentElement.lang = prefs.ui;
  }, [prefs]);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [readinessError, setReadinessError] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    let timer = 0;
    async function check() {
      try {
        const response = await fetch("/api/capabilities", {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error("Capabilities request failed");
        setCapabilities(await response.json());
        setReadinessError(false);
      } catch {
        if (!request.signal.aborted) setReadinessError(true);
      }
      if (!request.signal.aborted) timer = window.setTimeout(check, 3000);
    }
    void check();
    return () => {
      request.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const demo = capabilities?.mode === "public_demo";
  const cloud = !!capabilities?.sarvam_configured && !localPractice && !providerCheck && !showReports;
  const regionalOptions: Locale[] = cloud ? capabilities?.conversation_locales?.filter(locale => locale === "mr-IN" || locale === "bn-IN") ?? [] : [];
  const labels = {"mr-IN":"Marathi (beta)", "bn-IN":"Bengali (beta)", "hi-IN":"Hindi", "en-IN":"English"};
  const input = cloud && regionalInput && regionalOptions.includes(regionalInput) ? regionalInput : prefs.input;
  const output = cloud && regionalOutput && regionalOptions.includes(regionalOutput) ? regionalOutput : prefs.output;

  function selectSpeech(side: "input" | "output", locale: Locale) {
    const setRegional = side === "input" ? setRegionalInput : setRegionalOutput;
    if (locale === "mr-IN" || locale === "bn-IN") {
      setRegional(locale);
    } else {
      if (cloud) setRegional(undefined);
      setPrefs({...prefs, [side]:locale});
    }
  }

  return <>
    <p className="notice">{t("काल्पनिक अभ्यास। यह वास्तविक सुरक्षा प्रशिक्षण नहीं है।", "Learning demo only. This app cannot certify competence or authorize work.")}</p>
    <details className="settings worker-language">
      <summary>{localPractice || !capabilities?.sarvam_configured ? t("भाषा और पर्यवेक्षक सेटिंग्स","Language and supervisor settings") : t("भाषा","Language")}</summary>
      <label>{t("स्क्रीन की भाषा","Interface and reading language")}
        <select value={prefs.ui} onChange={event => setPrefs({...prefs, ui: event.target.value as Preferences["ui"]})}>
          <option value="en">English</option><option value="hi">हिंदी</option>
        </select>
      </label>
      <label>{t("बोलने की भाषा","Speech input language")}
        <select value={input} onChange={event => selectSpeech("input", event.target.value as Locale)}>
          <option value="hi-IN">Hindi</option><option value="en-IN">English</option>
          {regionalOptions.map(locale => <option key={locale} value={locale}>{labels[locale]}</option>)}
        </select>
      </label>
      <label>{t("ऑडियो की भाषा","Spoken output language")}
        <select value={output} onChange={event => selectSpeech("output", event.target.value as Locale)}>
          <option value="hi-IN">Hindi</option><option value="en-IN">English</option>
          {regionalOptions.map(locale => <option key={locale} value={locale}>{labels[locale]}</option>)}
        </select>
      </label>
      {regionalOptions.length > 0 && <p>{t("मराठी और बंगाली बीटा हैं। ये ऑनलाइन बातचीत के लिए उपलब्ध हैं।","Marathi and Bengali are in beta and available in online conversation.")}</p>}
      {capabilities && !demo && (!capabilities.sarvam_configured || localPractice) && <>
      <label>{t("जवाब कैसे जाँचें","Transcript review")}
        <select value={prefs.transcript} onChange={event => setPrefs({...prefs, transcript: event.target.value as Preferences["transcript"]})}>
          <option value="native">{t("मूल लिपि और ऑडियो","Original script and audio")}</option>
          <option value="listen">{t("पहले ऑडियो","Listen first")}</option>
        </select>
      </label>
      <label>{t("आवाज़ सेवा","Speech provider")}
        <select value={prefs.provider} onChange={event => setPrefs({...prefs, provider: event.target.value as Provider})}>
          <option value="local">{t("स्थानीय","Local · audio stays on this computer")}</option>
          <option value="sarvam" disabled={!capabilities?.sarvam_configured}>Sarvam · {capabilities?.sarvam_configured ? "configured" : "key not configured"}</option>
        </select>
      </label>
      {prefs.provider === "sarvam" && <p>Enhanced mode sends recordings and spoken text to Sarvam. Use only with participant consent.</p>}
      <button type="button" onClick={() => setProviderCheck(value => !value)}>{providerCheck ? "Close speech check" : "Supervisor speech check"}</button>
      {providerCheck && <section aria-label="Supervisor speech check">
        <p>Record a test phrase. This check shows raw text, latency and audio levels. It does not save a training answer. Comparing with Sarvam sends the same recording to Sarvam.</p>
        <SpeechLab key={"check-" + prefs.input + prefs.provider} scope="provider-check" prompt="" onTranscript={() => {}}
          prefs={prefs} capabilities={capabilities} readinessError={readinessError} />
      </section>}
      </>}
    </details>
    {capabilities?.sarvam_configured && !localPractice && providerCheck &&
      <section aria-label="Speech diagnostics">
      {speechFailure && <><p>{t("आखिरी पहचान विफलता","Last recognition failure")}</p><pre>{speechFailure}</pre></>}
      <SpeechLab key={"conversation-check-" + prefs.input + prefs.provider} scope="provider-check" prompt="" onTranscript={() => {}}
        prefs={prefs} capabilities={capabilities} readinessError={readinessError} /></section>}
    {showReports && <LearningReports ui={prefs.ui} />}
    {demo && <p role="status">{t("सार्वजनिक डेमो। निजी जानकारी न दें।", "Public demo. Use a sample code and leave out personal information.")}</p>}
    {demo && !capabilities?.sarvam_configured && <p role="alert">Cloud practice is temporarily unavailable. Please try again later.</p>}
    {capabilities?.sarvam_configured && !localPractice && !providerCheck && !showReports &&
      <Conversation publicDemo={demo} ui={prefs.ui} input={input} output={output} silenceMs={silenceMs} sensitivity={sensitivity} localAvailable={capabilities.asr_available} onClose={() => setShowReports(true)} />}
    {capabilities && !demo && (!capabilities.sarvam_configured || localPractice) && !showReports && <>
    {!!capabilities && !capabilities.sarvam_configured && <p>Cloud conversation is unavailable here. Local practice is available below.</p>}
    <p className="readiness-status" role="status">
      {readinessError ? t("आवाज़ सेवा से संपर्क नहीं हो सका।","Speech readiness could not be checked.") :
        t("रिकॉर्डिंग","Speech input") + " · " + ((prefs.provider === "sarvam" ? capabilities?.sarvam_configured : capabilities?.asr_available)
          ? t("तैयार","Ready") : t("लोड हो रही है या अनुपलब्ध","Loading or unavailable")) + " / " +
        t("ऑडियो","Spoken output") + " · " + ((prefs.provider === "sarvam" ? capabilities?.sarvam_configured : capabilities?.voice_locales?.includes(prefs.output))
          ? t("तैयार","Ready") : t("अभी उपलब्ध नहीं","Not available yet"))}
    </p>
    {!providerCheck && <Training t={t} semanticAvailable={!!capabilities?.sarvam_configured} outputLanguage={prefs.output} listenFirst={prefs.transcript === "listen"} remoteSpeech={prefs.provider === "sarvam"} speech={props =>
      <SpeechLab key={props.scope + prefs.input + prefs.provider} {...props} prefs={prefs} capabilities={capabilities} readinessError={readinessError} />} />}
    </>}
    <details className="settings">
      <summary>{t("पर्यवेक्षक","Supervisor")}</summary>
      {capabilities?.sarvam_configured && <>
      <label>Pause before sending
        <select value={silenceMs} onChange={event => {
          const value = Number(event.target.value);
          setSilenceMs(value);
          localStorage.setItem("bolsuraksha.silence", String(value));
        }}><option value={2000}>2 seconds</option><option value={2500}>2.5 seconds</option></select>
      </label>
      <label>{t("माइक्रोफ़ोन संवेदनशीलता","Microphone sensitivity")}
        <select value={sensitivity} onChange={event => setSensitivity(Number(event.target.value))}>
          <option value={0.012}>{t("सामान्य","Normal")}</option>
          <option value={0.007}>{t("धीमी आवाज़","Quiet voice")}</option>
          <option value={0.024}>{t("शोर वाली जगह","Noisy room")}</option>
        </select>
      </label>
      {!demo && <>
      <p>Cloud conversation uses Sarvam for speech and instruction. Local practice uses the existing settings.</p>
      <button onClick={() => { if (!localPractice) setPrefs({...prefs, provider:"local"}); setLocalPractice(value => !value); setShowReports(false); setProviderCheck(false); }}>{localPractice ? "Open conversation practice" : "Open local practice"}</button>
      <button onClick={toggleSpeechDiagnostics}>{providerCheck ? "Close diagnostics" : "Speech diagnostics"}</button>
      </>}
      </>}
      <button onClick={() => { setShowReports(value => !value); setProviderCheck(false); }}>{showReports ? "Close learning reports" : "Learning reports"}</button>
    </details>
  </>;
}

createRoot(document.getElementById("speech-status")!).render(<App />);
