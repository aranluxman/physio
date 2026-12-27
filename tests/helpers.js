let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { pass++; console.log('  ok  ', label); }
  else { fail++; console.log('  FAIL', label, '| got', a, 'want', b); }
}
const ok = (value, label) => eq(!!value, true, label);
function throws(fn, pattern, label) {
  try { fn(); } catch (e) { return ok(pattern.test(e.message), label); }
  ok(false, label);
}
function done() {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
module.exports = { eq, ok, throws, done };
