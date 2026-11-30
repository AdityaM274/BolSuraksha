const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright-core");
const assert=require("node:assert/strict");
const base=process.env.BOLSURAKSHA_URL || "http://127.0.0.1:3003";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  let id;
  try {
    const page=await browser.newPage({viewport:{width:390,height:850}});
    await page.goto(base);
    await page.getByText(/Marathi and Bengali are in beta/).waitFor({state:"attached"});
    await page.getByText("Language",{exact:true}).click();
    const input=page.getByLabel("Speech input language");
    const output=page.getByLabel("Spoken output language");
    await input.selectOption("mr-IN");
    await output.selectOption("mr-IN");
    await page.getByLabel("Worker code").fill("QA-UI");
    await page.getByRole("checkbox").check();
    const [created]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/api/conversations") && r.status()===201),
      page.getByRole("button",{name:"Start with keyboard"}).click()
    ]);
    id=(await created.json()).id;
    await page.locator(".instructor-caption[lang=mr]").waitFor();
    await output.selectOption("bn-IN");
    assert.equal(await input.inputValue(),"mr-IN");
    await page.getByRole("button",{name:"Help",exact:true}).click();
    await page.locator(".instructor-caption[lang=bn]").waitFor();
    assert.match(await page.locator(".instructor-caption").textContent(),/[\u0980-\u09ff]/);
    const saved=await (await fetch(base+"/api/sessions/"+id)).json();
    assert.deepEqual(saved.dialogue.turns.map(x=>x.output_language),["mr-IN","bn-IN"]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log("PASS Chrome 390 px, independent language controls and Marathi-to-Bengali switch in one session");
  } finally {
    if(id) await fetch(base+"/api/sessions/"+id,{method:"DELETE"});
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
