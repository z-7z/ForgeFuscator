const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { controlFlowEligible } = require('../server/core/obfuscator');
const { scatterStringConstants } = require('../server/core/string-scatter');
const { normalizeOptions, PRESETS } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v36-features-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
function assertRuns(source, options) {
  const expected = run(source).stdout;
  const code = obfuscate(source, options);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
  return code;
}
function fragment(piece) {
  const q1 = piece.indexOf('"');
  const q2 = piece.indexOf('"', q1 + 1);
  return piece.slice(q1 + 1, q2);
}
test('stringSplit and controlFlowPartial are validated and default to off', () => {
  assert.equal(normalizeOptions({}).stringSplit, false);
  assert.equal(normalizeOptions({}).controlFlowPartial, false);
  assert.equal(normalizeOptions({ stringSplit: true }).stringSplit, true);
  assert.equal(normalizeOptions({ controlFlowPartial: true }).controlFlowPartial, true);
  assert.throws(() => normalizeOptions({ stringSplit: 'yes' }), /boolean/);
});
test('scatter splits plain string literals and reassembles them', () => {
  const out = scatterStringConstants('local s="abcdefgh"');
  assert.ok(out.includes(')..('), 'expected a concat expression: ' + out);
  assert.ok(!out.includes('"abcdefgh"'));
  const parts = out.split(')..(');
  assert.equal(fragment(parts[0]) + fragment(parts[1]), 'abcdefgh');
});
test('scatter skips escapes, type aliases, annotations and comments', () => {
  assert.equal(scatterStringConstants('local s="abc\\ndef"'), 'local s="abc\\ndef"');
  assert.equal(scatterStringConstants('type t="abcdefgh"'), 'type t="abcdefgh"');
  assert.equal(scatterStringConstants('-- "abcdefgh"\nlocal x=1'), '-- "abcdefgh"\nlocal x=1');
  const annotated = scatterStringConstants('local x: "abcdefgh" = "abcdefgh"');
  assert.ok(annotated.includes(': "abcdefgh"'));
  const rhs = annotated.slice(annotated.indexOf('=') + 1);
  const parts = rhs.split(')..(');
  assert.equal(fragment(parts[0]) + fragment(parts[1]), 'abcdefgh');
});
test('scatter keeps method call arguments scattered', () => {
  const out = scatterStringConstants('print(obj:foo("abcdefgh"))');
  const parts = out.split(')..(');
  assert.equal(fragment(parts[0]) + fragment(parts[1]), 'abcdefgh', out);
});
test('stringSplit build runs and prints the same output', () => {
  assertRuns('print("hello scattered world")', { stringSplit: true });
});
test('controlFlowEligible partial profile widens acceptance', () => {
  const roblox = 'local x=task.wait';
  assert.equal(controlFlowEligible(roblox, false), false);
  assert.equal(controlFlowEligible(roblox, true), true);
  const parts = ['local t={}'];
  for (let k = 1; k <= 2500; k++) parts.push('t[' + k + ']=' + k);
  parts.push('print(t[2500])');
  const big = parts.join('\n');
  assert.equal(controlFlowEligible(big, false), false);
  assert.equal(controlFlowEligible(big, true), true);
});
test('partial control flow flattens Roblox-style source and runs', () => {
  const source = 'local t="started now"\nif task then t=t.."task" end\nprint(t)';
  assertRuns(source, { controlFlow: true, controlFlowPartial: true, antiConstant: true, stringSplit: true });
});
test('partial control flow handles a large source and runs', () => {
  const parts = ['local t={}'];
  for (let k = 1; k <= 2500; k++) parts.push('t[' + k + ']=' + k);
  parts.push('print(t[2500])');
  assertRuns(parts.join('\n'), { controlFlow: true, controlFlowPartial: true });
});
test('max preset enables the new layers', () => {
  assert.equal(PRESETS.max.stringSplit, true);
  assert.equal(PRESETS.max.controlFlowPartial, true);
  assert.equal(normalizeOptions(PRESETS.max).stringSplit, true);
  assert.equal(normalizeOptions(PRESETS.max).controlFlowPartial, true);
});
