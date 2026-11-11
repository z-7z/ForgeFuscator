const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, PRESETS } = require('../server/core/options');
const { generateKeyCircuit } = require('../server/core/key-circuit');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v34-features-test-'));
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
test('decoys option is validated and defaults to off', () => {
  assert.equal(normalizeOptions({ decoys: true }).decoys, true);
  assert.equal(normalizeOptions({}).decoys, false);
  assert.throws(() => normalizeOptions({ decoys: 'yes' }), /boolean/);
});
test('presets normalize cleanly', () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    const merged = normalizeOptions(preset);
    for (const [key, value] of Object.entries(preset)) assert.equal(merged[key], value);
  }
});
test('decoys build runs and prints the same output', () => {
  assertRuns('print("decoy-ok")', { decoys: true });
});
test('decoys build is larger than the plain build', () => {
  // v3.13.26: per-build masked kdf tables and random filler junk make a
  // single-seed length comparison noisy - the plain build can luck into
  // fatter junk than the decoys build. The guaranteed decoy invariant is
  // the extra sealed chunk slots, so the decoys total must exceed the
  // plain total across seeds.
  const source = 'print("size-check")';
  let plainTotal = 0;
  let decoysTotal = 0;
  for (const seed of ['size-check', 'size-a', 'size-b', 'size-c']) {
    plainTotal += obfuscate(source, { seed }).length;
    decoysTotal += obfuscate(source, { seed, decoys: true }).length;
  }
  assert.ok(decoysTotal > plainTotal, 'decoys builds must add bulk in total');
});
test('decoys with compress still runs', () => {
  assertRuns('print("decoy-compress")', { decoys: true, compress: true });
});
test('key circuit uses at least 64 ops', () => {
  const circuit = generateKeyCircuit();
  assert.ok(circuit.ops.length >= 64 && circuit.ops.length <= 128);
});
test('roblox preset builds and runs with no loadstring', () => {
  const code = assertRuns('print("preset-roblox")', PRESETS.roblox);
  assert.equal(code.includes('loadstring'), false);
});
test('antiEnvProbe is validated and defaults to off', () => {
  assert.equal(normalizeOptions({}).antiEnvProbe, false);
  assert.equal(normalizeOptions({ antiEnvProbe: true }).antiEnvProbe, true);
  assert.throws(() => normalizeOptions({ antiEnvProbe: 'yes' }), /boolean/);
});
test('antiEnvProbe build runs and prints the same output', () => {
  assertRuns('print("anti-env-probe")', { antiEnvProbe: true });
});
test('large builds adopt the compact size policy', () => {
  const { applyPerformancePolicy } = require('../server/core/performance-policy');
  const large = applyPerformancePolicy({ compact: false, compress: false, controlFlow: true }, 200 * 1024);
  assert.equal(large.compact, true);
  assert.equal(large.compress, true);
  assert.equal(large.controlFlow, false);
  const small = applyPerformancePolicy({ compact: false, compress: false, controlFlow: true }, 1024);
  assert.equal(small.compact, false);
  assert.equal(small.compress, false);
  assert.equal(small.controlFlow, true);
});
