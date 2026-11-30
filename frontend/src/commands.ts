function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[।!?.,،]+/g, " ").replace(/\s+/g, " ").trim();
}

export function isStart(text: string) {
  const command = normalize(text);
  const subject = /अभ्यास|डेमो|प्रैक्टिस|\b(?:practice|abhyaas|abhyas|demo|session)\b/u;
  const action = /शुरू|शुरु|सुरू|सुरु|चालू|\b(?:start|shuru|shuroo)\b/u;
  const opposed = /नहीं|नही|मत|रुको|शायद|\b(?:no|not|don.t|stop|maybe)\b/u;
  return subject.test(command) && action.test(command) && !opposed.test(command);
}

export function confirmation(text: string): boolean | undefined {
  const command = normalize(text);
  if (["हाँ", "हां", "जी हाँ", "जी हां", "हाँ जी", "हां जी", "सही है", "बिल्कुल सही", "haan", "han", "ji haan", "yes", "yes please", "that is correct"].includes(command)) return true;
  if (["नहीं", "नही", "जी नहीं", "गलत है", "nahin", "nahi", "no", "no thanks"].includes(command)) return false;
}
