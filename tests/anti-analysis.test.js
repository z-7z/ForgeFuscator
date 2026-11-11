const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate, RIGHTS_WATERMARK } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { compile } = require('../server/core/compiler');
const { generateKeyCircuit, evaluateCircuit, emitCircuitSource } = require('../server/core/key-circuit');
const { maskStringConstants } = require('../server/core/anti-constant');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'anti-analysis-test-'));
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
test('antiDumper and antiConstant options are accepted and validated', () => {
  assert.equal(normalizeOptions({ antiDumper: true }).antiDumper, true);
  assert.equal(normalizeOptions({ antiConstant: true }).antiConstant, true);
  assert.throws(() => normalizeOptions({ antiDumper: 'yes' }), /boolean/);
  assert.throws(() => normalizeOptions({ antiConstant: 1 }), /boolean/);
});
test('key circuit produces unique 32-byte keys per build', () => {
  const a = evaluateCircuit(generateKeyCircuit());
  const b = evaluateCircuit(generateKeyCircuit());
  assert.equal(a.length, 32);
  assert.equal(b.length, 32);
  assert.notDeepEqual(a, b);
});
test('emitted circuit source compiles as Luau', () => {
  const source = emitCircuitSource(generateKeyCircuit());
  assert.doesNotThrow(() => compile(source));
});
test('default build runs with randomized key circuit', () => {
  assertRuns('local t=0 for i=1,10 do t+=i end print(t)', {});
});
test('antiConstant masks strings out of the output', () => {
  const code = assertRuns('print("SECRET_TOKEN_42")', { antiConstant: true });
  assert.equal(code.includes('SECRET_TOKEN_42'), false);
});
test('antiConstant handles escapes, table keys, unicode, interpolation and long strings', () => {
  assertRuns('print("a\tb")', { antiConstant: true });
  assertRuns('local t={["key"]=7}print(t.key)', { antiConstant: true });
  assertRuns('print("héllo")', { antiConstant: true });
  assertRuns('local w="w"print(`hi ${w}`)', { antiConstant: true });
  assertRuns('print([[ABC_DEF_123]])', { antiConstant: true });
  assertRuns('local s="aaa"print(s:rep(2))', { antiConstant: true });
});
test('maskStringConstants leaves require paths untouched', () => {
  const masked = maskStringConstants('local m=require("@lune/fs")');
  assert.ok(masked.includes('"@lune/fs"'));
});
test('antiDumper build runs within its time budget', () => {
  assertRuns('print("dump-guard-ok")', { antiDumper: true });
});
test('antiConstant combined with compact and robloxMode works', () => {
  const code = assertRuns('print("combo-constant")', { antiConstant: true, compact: true, robloxMode: true });
  assert.equal(code.includes('combo-constant'), false);
  assert.equal(code.includes('loadstring'), false);
});
test('tampered sealed output fails to run', () => {
  const code = obfuscate('print("tamper-check")');
  // v3.13.33: tamper must target the sealed bootstrap, not the rights
  // watermark that now opens every artifact.
  const corrupted = code.startsWith(RIGHTS_WATERMARK)
    ? RIGHTS_WATERMARK + code.slice(RIGHTS_WATERMARK.length).replace(/[a-zA-Z0-9]{12}/, 'XXXXXXXXXXXX')
    : code.replace(/[a-zA-Z0-9]{12}/, 'XXXXXXXXXXXX');
  assert.notEqual(corrupted, code);
  const result = run(corrupted);
  assert.notEqual(result.status, 0);
});
