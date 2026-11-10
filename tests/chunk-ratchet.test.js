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
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ratchet-test-'));
  try {
    const file = path.join(directory, (name || 'main') + '.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('key ratchet stays inside antiDumper (default off)', () => {
  assert.equal(normalizeOptions({}).antiDumper, false);
});
test('ratcheted builds run and print the same output (v3.13.12)', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  const variants = [
    { antiDumper: true },
    { antiDumper: true, traceResistant: true },
    { antiDumper: true, compress: true, decoys: true },
    { antiDumper: true, doubleEncryption: true, tripleEncryption: true, traceResistant: true, compress: true },
    { antiDumper: true, randomVM: true, traceResistant: true, compress: true },
    { antiDumper: true, antiTamper: true, bogusFlow: true, decoys: true },
    { protection: 'max' },
    { protection: 'roblox' },
  ];
  for (const extra of variants) {
    const result = run(obfuscate(source, extra), 'ratchet');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, '42\n', JSON.stringify(extra));
  }
});
test('closures keep working after ratcheted slot teardown (v3.13.12)', () => {
  const result = run(obfuscate('local function f(x) return x*3 end print(f(14))', { antiDumper: true }), 'ratchet-fn');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '42\n');
});
test('ratcheted output changes between builds', () => {
  assert.notEqual(obfuscate('print(1)', { antiDumper: true }), obfuscate('print(1)', { antiDumper: true }));
});
test('large lazy-region builds with antiDumper run intact (v3.13.12.1 regression)', () => {
  const lines = [];
  for (let i = 0; i < 220; i++) lines.push('local v' + i + '=' + (i * 7 + 1) + ' local w' + i + '=v' + i + '*' + (i % 9 + 2));
  lines.push('print(w100 + w150)');
  const big = lines.join('' + String.fromCharCode(10)) ;
  const expect = (100 * 7 + 1) * (100 % 9 + 2) + (150 * 7 + 1) * (150 % 9 + 2);
  const variants = [
    { antiDumper: true, lazyRegions: true },
    { antiDumper: true, hideVM: true },
    { antiDumper: true, hideVM: true, tripleEncryption: true, doubleEncryption: true },
    { antiDumper: true, tripleEncryption: true, doubleEncryption: true, traceResistant: true, compress: true, decoys: true },
    { protection: 'max' },
  ];
  for (const extra of variants) {
    const result = run(obfuscate(big, extra), 'big');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, String(expect) + '\n', JSON.stringify(extra));
  }
});

test('read-number-anchored ratchet runs intact across the failing matrix (v3.13.13)', () => {
  const lines = [];
  for (let i = 0; i < 260; i++) lines.push('local v' + i + '=' + (i * 7 + 1) + ' local w' + i + '=v' + i + '*' + (i % 9 + 2));
  lines.push('print(w100 + w150 + w200)');
  const big = lines.join('' + String.fromCharCode(10));
  const expect = (100 * 7 + 1) * (100 % 9 + 2) + (150 * 7 + 1) * (150 % 9 + 2) + (200 * 7 + 1) * (200 % 9 + 2);
  const variants = [
    { antiDumper: true, hideVM: true, tripleEncryption: true, doubleEncryption: true, lazyRegions: true },
    { antiDumper: true, hideVM: true, tripleEncryption: true, doubleEncryption: true, traceResistant: true, compress: true, decoys: true },
    { antiDumper: true, hideVM: true, randomVM: true, traceResistant: true, lazyRegions: true },
    { protection: 'max' },
    { protection: 'roblox' },
  ];
  for (const extra of variants) {
    const result = run(obfuscate(big, extra), 'anchored');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, String(expect) + '\n', JSON.stringify(extra));
  }
});
