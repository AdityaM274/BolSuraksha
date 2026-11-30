import assert from "node:assert/strict";
import { confirmation, isStart } from "../frontend/src/commands.ts";
for (const input of ["अभ्यास शुरू करें।", "अभ्यास सुरु करें", "Abhyaas shuru karein", "Start the demo session"]) {
  assert.equal(isStart(input), true, input);
}
for (const input of ["अभ्यास शुरू मत करो", "maybe start the demo", "डेमो", "hello"]) {
  assert.equal(isStart(input), false, input);
}
for (const input of ["हाँ।", "जी हां", " ji  haan! ", "Yes please"]) assert.equal(confirmation(input), true, input);
for (const input of ["नहीं।", "जी नहीं", "No thanks"]) assert.equal(confirmation(input), false, input);
for (const input of ["हाँ नहीं", "शायद हाँ", "I think so", ""]) assert.equal(confirmation(input), undefined, input);
console.log("PASS command normalization and uncertainty cases");
