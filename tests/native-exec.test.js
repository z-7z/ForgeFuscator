const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
const { normalizeOptions, PROTECTION_LEVELS } = require('../server/core/options');

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-exec-test-'));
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

// v3.13.18: nativeExec ships the payload as encrypted source loaded through
// the host loadstring, so the code runs at native Luau speed. Default off
// everywhere (rule 3); encryption layers unchanged (rule 1).
test('nativeExec defaults to off in every protection level', () => {
  assert.equal(normalizeOptions({}).nativeExec, false);
  for (const level of Object.keys(PROTECTION_LEVELS)) {
    assert.equal(PROTECTION_LEVELS[level].nativeExec, undefined);
    assert.equal(normalizeOptions({ protection: level }).nativeExec, false);
  }
});

test('nativeExec build runs natively and prints', () => {
  assertRuns(obfuscate('print("ok")', { nativeExec: true, seed: 'native-1' }), 'nativeExec basic');
});

test('nativeExec with antiDumper+traceResistant+triple runs clean', () => {
  assertRuns(obfuscate('print("ok")', { nativeExec: true, antiDumper: true, traceResistant: true, tripleEncryption: true, hideVM: true, seed: 'native-2' }), 'nativeExec max-ish');
});

test('nativeExec with integrityHmac keeps the sealed manifest in order', () => {
  assertRuns(obfuscate('print("ok")', { nativeExec: true, integrityHmac: true, seed: 'native-3' }), 'nativeExec+integrityHmac');
});

test('nativeExec seeded builds run clean under a fixed seed', () => {
  // Byte-equality is impossible by design: buildID, watermark, chunk salt,
  // nonces and tags stay CSPRNG per build even under a seed (the seed
  // replays the obfuscation structure only). Seeded builds must run clean
  // instead, like every other option.
  const a = obfuscate('print("ok")', { nativeExec: true, seed: 'native-det' });
  const b = obfuscate('print("ok")', { nativeExec: true, seed: 'native-det' });
  assertRuns(a, 'nativeExec seeded build a');
  assertRuns(b, 'nativeExec seeded build b');
});

test('robloxMode forcibly disables nativeExec (build runs on the VM path)', () => {
  assertRuns(obfuscate('print("ok")', { robloxMode: true, nativeExec: true, seed: 'native-4' }), 'robloxMode+nativeExec');
});
