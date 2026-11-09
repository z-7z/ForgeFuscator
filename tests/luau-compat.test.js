const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');

function run(code, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luau-compat-'));
  try {
    const file = path.join(dir, (name || 'run') + '.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// The combination that shipped the v3.13.11.1 hotfix (traceResistant +
// antiDumper generated an invalid "return local") was never exercised by CI.
// Every post-v3.13 toggle is now built and executed on top of that exact base.
const base = { antiDumper: true, traceResistant: true };
const toggles = ['antiLogger', 'antiEnvProbe', 'decoys', 'compress', 'compact', 'bogusFlow', 'antiConstant', 'stringSplit', 'randomVM', 'doubleEncryption', 'tripleEncryption', 'coroutineIsolate', 'antiTamper', 'antiHook'];

test('every post-v3.13 toggle composes with antiDumper+traceResistant (v3.13.11.2)', () => {
  const source = 'local function f(x) return x*3 end print(f(14))';
  for (const key of toggles) {
    const options = { ...base, [key]: true };
    const result = run(obfuscate(source, options), key);
    assert.equal(result.status, 0, key + ': ' + result.stderr);
    assert.equal(result.stdout, '42\n', key);
  }
});

test('aggressive stacks and all protection levels build and run', () => {
  const source = 'local function f(x) return x*3 end print(f(14))';
  const stacks = [
    { antiDumper: true, traceResistant: true, antiLogger: true, antiEnvProbe: true, decoys: true, bogusFlow: true, compress: true, compact: true },
    { antiDumper: true, traceResistant: true, randomVM: true, doubleEncryption: true, tripleEncryption: true, compress: true, decoys: true },
    { protection: 'fast' },
    { protection: 'balanced' },
    { protection: 'max' },
    { protection: 'roblox' },
    { robloxMode: true, antiDumper: true, traceResistant: true, compress: true, decoys: true, randomVM: true, antiLogger: true },
  ];
  for (const extra of stacks) {
    const label = JSON.stringify(extra);
    const result = run(obfuscate(source, extra), 'stack');
    assert.equal(result.status, 0, label + ': ' + result.stderr);
    assert.equal(result.stdout, '42\n', label);
  }
});

test('roblox mode output is LuaU-only: no restricted host globals', () => {
  const builds = [
    { protection: 'roblox' },
    { robloxMode: true, antiDumper: true, traceResistant: true, compress: true, decoys: true, antiLogger: true, antiEnvProbe: true, randomVM: true },
  ];
  const banned = ['setfenv', 'loadstring', 'debug.'];
  for (const options of builds) {
    const label = JSON.stringify(options);
    const output = obfuscate('print("roblox-luau")', options);
    for (const token of banned) {
      assert.ok(!output.includes(token), token + ' leaked into robloxMode output: ' + label);
    }
    assert.ok(!/\breturn\s+local\b/.test(output), 'invalid return-local reached output: ' + label);
    const result = run(output, 'roblox');
    assert.equal(result.status, 0, label + ': ' + result.stderr);
    assert.equal(result.stdout, 'roblox-luau\n', label);
  }
});
