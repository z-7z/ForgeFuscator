const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrity-hmac-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('integrityHmac defaults to off and is not part of any protection level', () => {
  assert.equal(defaults.integrityHmac, false);
  assert.equal(normalizeOptions({}).integrityHmac, false);
  for (const level of ['fast', 'balanced', 'max', 'roblox']) {
    assert.equal(normalizeOptions({ protection: level }).integrityHmac, false);
  }
  assert.throws(() => normalizeOptions({ integrityHmac: 'yes' }), /boolean/);
});

test('integrityHmac builds run clean and plain builds stay without it', () => {
  const guarded = obfuscate('print("ok")', { integrityHmac: true });
  const plain = obfuscate('print("ok")', {});
  assert.ok(!/[\r\n]/.test(guarded));
  assert.ok(!guarded.includes('E70:'));
  assert.ok(!plain.includes('E70:'));
  const result = run(guarded);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok((result.stdout || '').includes('ok'));
});

test('integrityHmac is deterministic under a fixed seed', () => {
  const a = obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' });
  const b = obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' });
  assert.equal(a, b);
});

test('a patched bootstrap state fails the sealed integrity check', () => {
  // With the runtime state chain disabled, the only remaining consumer of
  // the terminal state constant passed to the check is the sealed integrity
  // chunk: tampering with the value must abort the run with E70.
  const code = obfuscate('print("ok")', { integrityHmac: true, runtimeStateChain: false, seed: 'ihmac-tamper' });
  const pattern = /(\d+),(\d+),table\.concat\(/;
  assert.equal((code.match(pattern) || []).length, 1, 'integrity check call not found exactly once');
  const tampered = code.replace(pattern, (m, a, b) => a + ',' + (Number(b) + 1) + ',table.concat(');
  const result = run(tampered);
  assert.notEqual(result.status, 0);
  assert.ok((result.stderr || '').includes('E70'), result.stderr || result.stdout);
});
