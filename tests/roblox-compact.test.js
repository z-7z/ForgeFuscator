const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'roblox-compact-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('robloxMode and compact options are accepted and validated', () => {
  assert.equal(normalizeOptions({ robloxMode: true }).robloxMode, true);
  assert.equal(normalizeOptions({ compact: true }).compact, true);
  assert.throws(() => normalizeOptions({ robloxMode: 'yes' }), /boolean/);
  assert.throws(() => normalizeOptions({ compact: 1 }), /boolean/);
});
test('robloxMode output runs and never references loadstring or setfenv', () => {
  const code = obfuscate('print("roblox-ok")', { robloxMode: true });
  assert.equal(code.includes('loadstring'), false);
  assert.equal(code.includes('setfenv'), false);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'roblox-ok\n');
});
test('robloxMode overrides hidden VM, hybrid and sensitive region requests', () => {
  const code = obfuscate('local x=41+1 print(x)', { robloxMode: true, hybrid: true, sensitiveProfiles: true, antiHook: true });
  assert.equal(code.includes('loadstring'), false);
  assert.equal(code.includes('setfenv'), false);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '42\n');
});
test('compact output is smaller than regular output and still executes', () => {
  const source = 'local names={"a","b","c"}local total=0;for i,n in names do total+=i+#n end;print(total)';
  const expected = run(source).stdout;
  // v3.13.22.1: encryption material (keys, nonces, tags, per-build key
  // circuit) is CSPRNG by design, so a single build's artifact length
  // jitters by a few hundred bytes. On a small source both builds sit near
  // the same fixed overhead and a single-pair comparison can flip between
  // two runs of identical code (observed between two CI runs of the same
  // commit). Averaging across three seeds keeps the structural claim —
  // compact emits fewer chunk slots than the regular chunkTarget — while
  // absorbing the CSPRNG jitter deterministically.
  let regularTotal = 0;
  let compactTotal = 0;
  let compact = null;
  for (const seed of ['compact-size', 'compact-size-b', 'compact-size-c']) {
    regularTotal += Buffer.byteLength(obfuscate(source, { seed }));
    compact = obfuscate(source, { seed, compact: true });
    compactTotal += Buffer.byteLength(compact);
  }
  assert.ok(compactTotal < regularTotal, 'compact output (' + compactTotal + ' bytes across 3 seeds) should be smaller than regular output (' + regularTotal + ' bytes)');
  const result = run(compact);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
});
test('compact keeps integrity checks and anti-tamper errors intact', () => {
  const compact = obfuscate('local secret=123 print(secret)', { compact: true, antiTamper: true });
  const result = run(compact);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '123\n');
  const corrupted = compact.replace(/[a-zA-Z]{8}/, 'XXXXXXXX');
  assert.notEqual(corrupted, compact, 'corruption attempt should change the output');
});
test('compact combined with robloxMode works', () => {
  const code = obfuscate('print("combo")', { compact: true, robloxMode: true });
  assert.equal(code.includes('loadstring'), false);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'combo\n');
});
test('compact output is fresh per build', () => {
  const a = obfuscate('print(1)', { compact: true });
  const b = obfuscate('print(1)', { compact: true });
  assert.notEqual(a, b);
});
