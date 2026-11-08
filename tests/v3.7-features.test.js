const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const rng = require('../server/core/rng');
const { createSymbols } = require('../server/core/symbols');
const { scatterStringConstants } = require('../server/core/string-scatter');
const { tool, root } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v37-features-test-'));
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
test('seed option is validated and defaults to null', () => {
  assert.equal(normalizeOptions({}).seed, null);
  assert.equal(normalizeOptions({ seed: 'build-42' }).seed, 'build-42');
  assert.equal(normalizeOptions({ seed: 12345 }).seed, 12345);
  assert.throws(() => normalizeOptions({ seed: true }), /string, number or null/);
  assert.throws(() => normalizeOptions({ seed: '' }), /1 to 64/);
  assert.throws(() => normalizeOptions({ seed: 'x'.repeat(65) }), /1 to 64/);
});
test('rng replays the same stream under the same seed', () => {
  rng.setBuildSeed('repro');
  const first = [rng.randomInt(1000), rng.randomBytes(16).toString('hex'), rng.randomInt(5, 9)];
  rng.clearBuildSeed();
  rng.setBuildSeed('repro');
  const second = [rng.randomInt(1000), rng.randomBytes(16).toString('hex'), rng.randomInt(5, 9)];
  rng.clearBuildSeed();
  assert.deepEqual(first, second);
  rng.setBuildSeed('different');
  const third = rng.randomInt(2 ** 28);
  rng.clearBuildSeed();
  rng.setBuildSeed('repro');
  const fourth = rng.randomInt(2 ** 28);
  rng.clearBuildSeed();
  assert.notEqual(third, fourth);
});
test('rng stays CSPRNG without a seed', () => {
  rng.clearBuildSeed();
  const a = rng.randomBytes(8).toString('hex');
  const b = rng.randomBytes(8).toString('hex');
  assert.notEqual(a, b);
  const v = rng.randomInt(10, 20);
  assert.ok(v >= 10 && v < 20);
});
test('scatter and symbols are reproducible under the same seed', () => {
  const source = 'local s="abcdefgh"';
  rng.setBuildSeed('layers');
  const scatter1 = scatterStringConstants(source);
  const sym1 = createSymbols();
  rng.clearBuildSeed();
  rng.setBuildSeed('layers');
  const scatter2 = scatterStringConstants(source);
  const sym2 = createSymbols();
  rng.clearBuildSeed();
  assert.equal(scatter1, scatter2);
  assert.equal(sym1.name, sym2.name);
  assert.equal(sym1.decoder, sym2.decoder);
});
test('seeded build runs and prints the same output', () => {
  assertRuns('print("seed-ok")', { seed: 'v37', decoys: true, stringSplit: true, antiConstant: true, bogusFlow: true });
});
test('cli accepts --seed and writes single-line output', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v37-cli-'));
  try {
    const input = path.join(directory, 'in.luau');
    fs.writeFileSync(input, 'print("cli-seed-ok")' + String.fromCharCode(10));
    const outputs = [path.join(directory, 'a.luau'), path.join(directory, 'b.luau')];
    for (const out of outputs) {
      const r = spawnSync(process.execPath, [path.join(root, 'cli.js'), input, out, '--seed', 'v37', '--decoys'], { encoding: 'utf8', timeout: 60000 });
      assert.equal(r.status, 0, r.stderr);
      const code = fs.readFileSync(out, 'utf8');
      assert.ok(code.length > 0);
      assert.ok(!code.includes(String.fromCharCode(10)));
    }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('cli rejects --seed without a value', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v37-cli-err-'));
  try {
    const input = path.join(directory, 'in.luau');
    fs.writeFileSync(input, 'print(1)');
    const r = spawnSync(process.execPath, [path.join(root, 'cli.js'), input, path.join(directory, 'o.luau'), '--seed'], { encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--seed expects a value/);
    assert.ok(!fs.existsSync(path.join(directory, 'o.luau')));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('cli --watch writes the initial build and keeps watching', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v37-watch-'));
  try {
    const input = path.join(directory, 'in.luau');
    fs.writeFileSync(input, 'print("watch-ok")');
    const out = path.join(directory, 'o.luau');
    spawnSync(process.execPath, [path.join(root, 'cli.js'), input, out, '--watch'], { encoding: 'utf8', timeout: 5000 });
    assert.ok(fs.existsSync(out));
    assert.ok(fs.readFileSync(out, 'utf8').length > 0);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
