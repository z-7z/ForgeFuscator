const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, PROTECTION_LEVELS } = require('../server/core/options');
const { tool } = require('../server/core/tools');
const ROOT = path.resolve(__dirname, '..');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'protection-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('protection is validated and defaults to off', () => {
  assert.equal(normalizeOptions({}).protection, undefined);
  assert.throws(() => normalizeOptions({ protection: 'extreme' }), /Unknown protection level/);
  assert.throws(() => normalizeOptions({ protection: true }), /protection must be a string/);
  for (const level of Object.keys(PROTECTION_LEVELS)) assert.equal(normalizeOptions({ protection: level }).protection, level);
});
test('protection levels expand to option bundles', () => {
  const fast = normalizeOptions({ protection: 'fast' });
  assert.equal(fast.compact, true);
  assert.equal(fast.compress, true);
  assert.equal(fast.controlFlow, false);
  const balanced = normalizeOptions({ protection: 'balanced' });
  assert.equal(balanced.controlFlow, true);
  assert.equal(balanced.antiDumper, true);
  assert.equal(balanced.antiEnvProbe, true);
  const maxed = normalizeOptions({ protection: 'max' });
  assert.equal(maxed.decoys, true);
  assert.equal(maxed.antiEnvProbe, true);
  assert.equal(maxed.doubleEncryption, true);
  const roblox = normalizeOptions({ protection: 'roblox' });
  assert.equal(roblox.robloxMode, true);
  assert.equal(roblox.antiEnvProbe, true);
});
test('explicit options override the protection level', () => {
  assert.equal(normalizeOptions({ protection: 'balanced', controlFlow: false }).controlFlow, false);
});
test('protection builds run and print the same output', () => {
  const source = 'print("protection-level")';
  const expected = run(source).stdout;
  for (const level of ['fast', 'balanced', 'max', 'roblox']) {
    const result = run(obfuscate(source, { protection: level }));
    assert.equal(result.status, 0, level + ': ' + result.stderr);
    assert.equal(result.stdout, expected);
  }
});
test('cli accepts --protection', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'protection-cli-'));
  try {
    const input = path.join(directory, 'in.luau');
    const output = path.join(directory, 'out.luau');
    fs.writeFileSync(input, 'print("cli-protection")');
    const result = spawnSync(process.execPath, ['cli.js', input, output, '--protection', 'balanced'], { encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024, cwd: ROOT });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(output), true);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('cli rejects an unknown protection level', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'protection-cli2-'));
  try {
    const input = path.join(directory, 'in.luau');
    const output = path.join(directory, 'out.luau');
    fs.writeFileSync(input, 'print("x")');
    const result = spawnSync(process.execPath, ['cli.js', input, output, '--protection', 'extreme'], { encoding: 'utf8', timeout: 60000, cwd: ROOT });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /protection/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
