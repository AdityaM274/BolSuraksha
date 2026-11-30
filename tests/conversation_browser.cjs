// Run with PLAYWRIGHT_MODULE and CHROME_PATH pointing to installed test tooling.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright-core");

const base = process.env.BOLSURAKSHA_URL || "http://localhost:3000";
const alias = "W982";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const samples = [];
  for (const text of [
    "मैं सुपरवाइज़र को बताऊँगा कि रास्ते में सामान पड़ा है।",
    "वह मुख्य गेट के पास है।",
    "बाल बाल बचने का मतलब आसान भाषा में क्या है?",
    "मैं जानना चाहता हूँ कि रिपोर्ट कैसे करूँ।",
  ]) {
    const options = {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({provider:"local",locale:"hi-IN",text}),
    };
    let fixture;
    for (let attempt = 0; attempt < 5; attempt++) {
      fixture = await fetch(base + "/api/speech/synthesize", options);
      if (fixture.status === 200) break;
      if (![429,503].includes(fixture.status)) break;
      await fixture.body.cancel();
      await delay(1000);
    }
    assert.equal(fixture.status, 200);
    samples.push(Buffer.from(await fixture.arrayBuffer()).toString("base64"));
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ["--disable-background-timer-throttling"] });
  let sid;
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 850 } });
    page.setDefaultTimeout(45_000);
    await page.addInitScript(({ samples }) => {
      let opens = 0;
      window.testTracks = [];
      window.overlap = false;
      window.interruptOnce = false;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function() {
        window.overlap ||= window.testTracks.some(track => track.readyState === "live");
        const result = play.call(this);
        if (window.interruptOnce) {
          window.interruptOnce = false;
          void result.then(() => setTimeout(() => this.pause(), 100)).catch(() => {});
        }
        return result;
      };
      navigator.mediaDevices.getUserMedia = async () => {
        opens += 1;
        if (opens === 1) throw new DOMException("Blocked by test", "NotAllowedError");
        const context = new AudioContext();
        const destination = context.createMediaStreamDestination();
        const track = destination.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          if (context.state !== "closed") void context.close();
        };
        window.testTracks.push(track);
        // Initial permission probe, synthesized Hindi clips, then no speech.
        if (opens >= 3 && opens < 3 + samples.length) {
          const bytes = Uint8Array.from(atob(samples[opens - 3]), char => char.charCodeAt(0));
          const source = context.createBufferSource();
          const clip = await context.decodeAudioData(bytes.buffer);
          const gain = context.createGain();
          gain.gain.value = opens === 4 ? 0.38 : 1;
          if (opens === 4) {
            const length = clip.length;
            const gap = Math.round(clip.sampleRate * 0.75);
            const split = Math.round(length / 2);
            const withPause = context.createBuffer(clip.numberOfChannels, length + gap, clip.sampleRate);
            for (let i = 0; i < clip.numberOfChannels; i++) {
              const data = clip.getChannelData(i);
              withPause.getChannelData(i).set(data.subarray(0, split));
              withPause.getChannelData(i).set(data.subarray(split), split + gap);
            }
            source.buffer = withPause;
          } else source.buffer = clip;
          source.connect(gain);
          gain.connect(destination);
          source.start(context.currentTime + 0.45);
        } else if (opens > 2) {
          const noise = context.createOscillator();
          const gain = context.createGain();
          gain.gain.value = 0.009;
          noise.connect(gain);
          gain.connect(destination);
          noise.start();
        }
        return destination.stream;
      };
    }, { samples });
    const button = name => page.getByRole("button", { name, exact: true });
    const state = name => page.locator(".conversation-state").getByText(name, { exact: true });
    let speakPosts = 0;
    let firstClip;
    let retriedClip = false;
    let asrCalls = 0;
    let fallbackClip;
    let fallbackVerified = false;
    await page.route("**/api/speech/transcribe?*", async route => {
      const data = route.request().postDataBuffer();
      asrCalls += 1;
      if (asrCalls === 5) {
        fallbackClip = data;
        return route.fulfill({status:503,json:{error:{code:"provider_auth",retryable:false}}});
      }
      if (new URL(route.request().url()).searchParams.get("provider") === "local") {
        assert.ok(fallbackClip.equals(data), "Local fallback must use the same recording");
        fallbackVerified = true;
        if (process.env.BOLSURAKSHA_SLOW_LOCAL_TEST) {
          const [response] = await Promise.all([route.fetch({timeout:58_000}), delay(31_000)]);
          assert.equal(response.status(), 200);
          return route.fulfill({response});
        }
      }
      if (!firstClip) {
        firstClip = data;
        return route.fulfill({status:503,json:{error:{code:"provider_upstream",retryable:true}}});
      }
      if (!retriedClip) {
        assert.ok(firstClip.equals(data), "Retry must reuse exact audio bytes");
        retriedClip = true;
      }
      return route.continue();
    });
    const captures = [];
    let previousTiming;
    const latencies = [];
    page.on("request", request => {
      if (request.url().includes("/turns") && request.postDataJSON().action === "speak") {
        speakPosts += 1;
        captures.push(request.postDataJSON().text);
      }
    });
    await page.goto(base);
    await page.getByRole("textbox", { name: "Worker code" }).fill(alias);
    await page.getByRole("checkbox").check();
    await button("Start conversation").click();
    await page.getByRole("alert").getByText(/Allow microphone access/).waitFor();
    const [created] = await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/conversations") && response.status() === 201),
      button("Start conversation").click(),
    ]);
    sid = (await created.json()).id;
    await state("Speaking").waitFor();
    await state("Listening").waitFor();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.evaluate(() => window.testTracks.filter(t => t.readyState === "live").length), 0);
    await button("Retry").click();
    for (let i = 0; i < samples.length - 1; i++) {
      const handle = await page.waitForFunction(previous => {
        const value = document.querySelector(".conversation-timing")?.textContent;
        return value && value !== previous ? value : false;
      }, previousTiming, {timeout:70_000});
      previousTiming = await handle.jsonValue();
      const ms = Number(previousTiming);
      assert.ok(ms > 0 && ms < 35_000, ms);
      latencies.push(ms);
    }
    assert.ok(retriedClip);
    assert.equal(speakPosts, samples.length - 1);
    if (process.env.BOL_SCREENSHOTS) {
      fs.mkdirSync(process.env.BOL_SCREENSHOTS, {recursive:true});
      await page.screenshot({path:process.env.BOL_SCREENSHOTS+"/Worker_Mobile.png",fullPage:true});
    }
    assert.ok(captures.every(text => text?.trim()));
    assert.equal(await page.evaluate(() => window.overlap), false);
    console.log("PASS three fixture turns with zero recording clicks at 390px. Last detected speech to playback:", latencies.join(", "), "ms");
    await page.getByRole("alert").getByText(/Online speech recognition is unavailable/).waitFor();
    assert.ok(await button("Retry").isDisabled());
    await button("Recognize this recording locally").click();
    await state("Speaking").waitFor({timeout:75000});
    assert.ok(fallbackVerified);
    console.log("PASS explicit same-clip local recognition after simulated auth failure");
    await state("Listening").waitFor();
    await page.getByText(/I didn’t hear anything/).waitFor();
    assert.equal(speakPosts, samples.length, "silence must not submit");
    assert.equal(await page.evaluate(() => window.testTracks.filter(t => t.readyState === "live").length), 0);
    await page.evaluate(() => { window.interruptOnce = true; });
    await button("Repeat").click();
    await state("Paused").waitFor();
    await button("Resume").click();
    await state("Speaking").waitFor();
    assert.equal(await page.evaluate(() => window.testTracks.filter(t => t.readyState === "live").length), 0);

    // Simulate the provider/API being unreachable once. Retry must reuse the same payload.
    let failedKey;
    await page.route("**/turns", async route => {
      const body = route.request().postDataJSON();
      if (body.action !== "help") return route.continue();
      if (!failedKey) {
        failedKey = body.idempotency_key;
        return route.fulfill({ status: 503, json: { detail: "The instructor did not respond. Retry." } });
      }
      assert.equal(body.idempotency_key, failedKey);
      await route.continue();
    });
    await button("Help").click();
    await page.getByRole("alert").getByText(/This step didn’t finish/).waitFor();
    await button("Retry").click();
    await state("Speaking").waitFor();
    await button("End conversation").click();
    await state("Finished").waitFor();
    await page.route("**/api/sessions", async route => {
      const response = await route.fetch();
      const records = await response.json();
      await route.fulfill({response, json:records.filter(record => record.id === sid)});
    });
    await button("View learning record").click();
    await page.getByText("Awaiting supervisor review", { exact: true }).waitFor();
    if (process.env.BOL_SCREENSHOTS) {
      await page.setViewportSize({width:1280,height:920});
      await page.screenshot({path:process.env.BOL_SCREENSHOTS+"/Supervisor_Desktop.png",fullPage:true});
    }
    await button("Save review").click();
    await page.getByText("Supervisor decision saved · Reviewed").waitFor();
    const saved = await (await fetch(base + "/api/sessions/" + sid)).json();
    assert.equal(saved.status, "reviewed");
    assert.equal(saved.dialogue.turns.filter(turn => turn.action === "help").length, 1);
    await page.reload();
    await page.getByText("Supervisor", { exact: true }).click();
    await button("Learning reports").click();
    await page.getByText("Supervisor decision saved · Reviewed").waitFor();
    await delay(100);
    console.log("PASS microphone denial, idle silence, interrupted playback, service failure retry, no audio overlap, durable review.");
  } finally {
    if (sid) await fetch(base + "/api/sessions/" + sid, { method: "DELETE" });
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
