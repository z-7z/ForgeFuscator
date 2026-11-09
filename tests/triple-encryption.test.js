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
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'triple-test-'));
  try {
    const file = path.join(directory, (name || 'main') + '.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('tripleEncryption defaults to off and is part of protection max', () => {
  assert.equal(normalizeOptions({}).tripleEncryption, false);
  assert.equal(normalizeOptions({ protection: 'max' }).tripleEncryption, true);
  assert.throws(() => normalizeOptions({ tripleEncryption: 'yes' }), /boolean/);
});
test('triple encryption build runs and prints the same output', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  const variants = [
    { tripleEncryption: true },
    { tripleEncryption: true, traceResistant: true },
    { tripleEncryption: true, antiTamper: true, compress: true, decoys: true },
    { tripleEncryption: true, compact: true, compress: true, traceResistant: true },
    { tripleEncryption: true, doubleEncryption: false },
  ];
  for (const extra of variants) {
    const result = run(obfuscate(source, extra), 'triple');
    assert.equal(result.status, 0, JSON.stringify(extra) + ': ' + result.stderr);
    assert.equal(result.stdout, '42\n');
  }
});
test('triple encryption composes with protection max', () => {
  const result = run(obfuscate('print("max-triple")', { protection: 'max' }), 'triple-max');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'max-triple\n');
});
test('triple encryption output changes between builds', () => {
  assert.notEqual(obfuscate('print(1)', { tripleEncryption: true }), obfuscate('print(1)', { tripleEncryption: true }));
});
