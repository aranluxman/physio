const { inputProblem, hasRedFlag, SCAN, CHAT, SUMMARY, MAX_IMAGE_CHARS } = require('../.test-build/supabase/functions/physio-ai/rules');
const { eq, ok, done } = require('./helpers');
const jpeg = 'data:image/jpeg;base64,/9j/4AAQ';

console.log('\ninput checks');
eq(inputProblem('hi', []), null, 'text alone is fine');
eq(inputProblem('', [jpeg]), null, 'a photo alone is fine');
ok(inputProblem('  ', []), 'nothing at all is refused');
ok(inputProblem('x'.repeat(6001), []), 'too much text is refused');
ok(inputProblem('', [jpeg, jpeg, jpeg, jpeg]), 'too many photos are refused');
ok(inputProblem('', ['https://example.com/a.jpg']), 'a web address is not a photo');
ok(inputProblem('', ['data:image/svg+xml;base64,AAAA']), 'svg is refused');
ok(inputProblem('', [jpeg + 'A'.repeat(MAX_IMAGE_CHARS)]), 'a huge photo is refused');
ok(inputProblem('', 'nope'), 'photos must be a list');

console.log('\nwarning signs');
for (const t of ['I have chest pain after the bridge', 'I can’t put any weight on it', "can't walk since yesterday",
  'numbness in my groin', 'I lost control of my bladder', 'my calf is swollen and hot', 'I want to die', 'I hit my head at practice'])
  ok(hasRedFlag(t), `flags: ${t}`);
for (const t of ['my hip is a bit sore', 'what does 3x10 mean', 'physio said go for a walk every day', 'chest press 3x10',
  "I can't do this today", 'calf raises 3x12', 'leg press, slow on the way down'])
  ok(!hasRedFlag(t), `leaves alone: ${t}`);

console.log('\nOpenAI strict mode: every object closed, every property required');
let bad = 0;
(function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.properties) {
    if (node.additionalProperties !== false) bad++;
    if (JSON.stringify(Object.keys(node.properties).sort()) !== JSON.stringify([...(node.required ?? [])].sort())) bad++;
  }
  Object.values(node).forEach(walk);
})([SCAN.schema, CHAT.schema, SUMMARY.schema]);
eq(bad, 0, 'schemas are valid for strict mode');
done();
