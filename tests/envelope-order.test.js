const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'envelope-order-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(code, label) {
  const result = run(code);
  assert.equal(result.status, 0, label + '\n' + (result.stderr || result.stdout));
  assert.ok((result.stdout || '').includes('ok'), label);
}

// v3.13.17.2 regression: with hideVM the engine chunk is consumed inside the
// first interpret call (read #2), so the expected read order must list the
// engine before the second verifier share — otherwise every hideVM+triple
// build fails with E44 on its second envelope read (Protection: Max).
test('hideVM+triple consumes the engine chunk in the expected order (E44 regression)', () => {
  assertRuns(obfuscate('print("ok")', { hideVM: true, tripleEncryption: true, seed: 'env-order-1' }), 'hideVM+triple');
});

test('compact+triple keeps the shared symbol chain in sync', () => {
  assertRuns(obfuscate('print("ok")', { compact: true, hideVM: true, tripleEncryption: true, seed: 'env-order-2' }), 'compact+triple');
});

test('hideVM+triple+integrityHmac keeps the sealed manifest in order', () => {
  assertRuns(obfuscate('print("ok")', { hideVM: true, tripleEncryption: true, integrityHmac: true, seed: 'env-order-3' }), 'hideVM+triple+integrityHmac');
});

test('hideVM+triple with core Max layers runs clean', () => {
  assertRuns(obfuscate('print("ok")', { hideVM: true, tripleEncryption: true, antiDumper: true, traceResistant: true, compact: true, compress: true, decoys: true, seed: 'env-order-4' }), 'max-core-layers');
});

test('non-triple seeded builds are unchanged by the reorder (no engine/verifierB swap)', () => {
  const a = obfuscate('print("ok")', { hideVM: true, seed: 'env-order-stable' });
  assert.ok(a.length > 0);
  assertRuns(a, 'non-triple');
});
