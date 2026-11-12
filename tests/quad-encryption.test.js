const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');
const { RIGHTS_WATERMARK } = require('../server/core/obfuscator');
const NL = String.fromCharCode(10);

function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quad-enc-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('quadrupleEncryption defaults off and ships in the max level', () => {
  assert.equal(defaults.quadrupleEncryption, false);
  assert.equal(normalizeOptions({}).quadrupleEncryption, false);
  assert.equal(normalizeOptions({ protection: 'max' }).quadrupleEncryption, true);
});

test('quad layer end-to-end: payload runs and matches', () => {
  const source = 'local a=2 local b=23 print(a*b)';
  for (let k = 0; k < 3; k++) {
    const r = run(obfuscate(source, { quadrupleEncryption: true, seed: 'quad-' + k }));
    assert.equal(r.status, 0, 'seed quad-' + k + ': ' + (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, '46' + NL);
  }
});

test('quad + double + triple randomized layer order still runs', () => {
  const source = 'local t={} for i=1,4 do t[i]=i*3 end print(t[2]+t[3])';
  const r = run(obfuscate(source, { quadrupleEncryption: true, doubleEncryption: true, tripleEncryption: true, seed: 'quad-all' }));
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.equal(r.stdout, '15' + NL);
});

test('quad + traceResistant + randomVM runs (strongest runtime path)', () => {
  const source = 'local f=function(a) return a+1 end print(f(41))';
  const r = run(obfuscate(source, { quadrupleEncryption: true, traceResistant: true, randomVM: true, seed: 'quad-tr' }));
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.equal(r.stdout, '42' + NL);
});

test('tampering a quad-layer ciphertext fails before the payload runs', () => {
  const code = obfuscate('print("quad-tamper")', { quadrupleEncryption: true, seed: 'quad-tamper' });
  const stripped = code.startsWith(RIGHTS_WATERMARK) ? code.slice(RIGHTS_WATERMARK.length) : code;
  const tampered = stripped.replace(/[a-zA-Z0-9]{12}/, 'XXXXXXXXXXXX');
  const r = run(tampered);
  assert.ok(!(r.stdout || '').includes('quad-tamper'), 'tampered quad artifact must never run its payload');
});
