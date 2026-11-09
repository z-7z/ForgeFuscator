const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source, name) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wipe-test-'));
  try {
    const file = path.join(directory, (name || 'main') + '.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('antiDumper memory wipe defaults off and is on in max', () => {
  assert.equal(normalizeOptions({}).antiDumper, false);
  assert.equal(normalizeOptions({ protection: 'max' }).antiDumper, true);
});
test('memory wipe builds run and print the same output (v3.13.11)', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  const variants = [
    { antiDumper: true },
    { antiDumper: true, traceResistant: true },
    { antiDumper: true, antiTamper: true, compress: true, decoys: true },
    { antiDumper: true, compact: true, compress: true, traceResistant: true },
    { antiDumper: true, tripleEncryption: true, compress: true },
    { antiDumper: true, randomVM: true, traceResistant: true },
  ];
  for (const extra of variants) {
    const result = run(obfuscate(source, extra), 'wipe');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, '42\n');
  }
});
test('entry closures keep working after slot teardown (v3.13.11)', () => {
  const result = run(obfuscate('local function f(x) return x*3 end print(f(14))', { antiDumper: true }), 'wipe-fn');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '42\n');
});
test('memory wipe composes with protection max', () => {
  const result = run(obfuscate('print("max-wipe")', { protection: 'max' }), 'wipe-max');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'max-wipe\n');
});
test('traceResistant antiDumper take release compiles (v3.13.11.1)', () => {
  const variants = [
    { antiDumper: true, traceResistant: true },
    { antiDumper: true, traceResistant: true, antiLogger: true, decoys: true },
    { protection: 'max' },
  ];
  for (const extra of variants) {
    const result = run(obfuscate('print("tr-wipe")', extra), 'wipe-tr');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, 'tr-wipe\n');
  }
});
test('memory wipe output changes between builds', () => {
  assert.notEqual(obfuscate('print(1)', { antiDumper: true }), obfuscate('print(1)', { antiDumper: true }));
});
