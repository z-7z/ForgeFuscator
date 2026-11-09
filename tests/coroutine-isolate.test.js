const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coroutine-isolate-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('coroutineIsolate is off by default and included in the max level', () => {
  assert.equal(defaults.coroutineIsolate, false);
  assert.equal(normalizeOptions({}).coroutineIsolate, false);
  assert.equal(normalizeOptions({ protection: 'max' }).coroutineIsolate, true);
});

test('coroutineIsolate wraps the payload entry in a coroutine', () => {
  const guarded = obfuscate('print("ok")', { coroutineIsolate: true });
  const plain = obfuscate('print("ok")', {});
  assert.ok(guarded.includes('coroutine.wrap'));
  assert.ok(!plain.includes('coroutine.wrap'));
});

test('coroutineIsolate artifacts run correctly on a clean host', () => {
  const result = runLuau(obfuscate('print("ok")', { coroutineIsolate: true }));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok((result.stdout || '').includes('ok'));
});

test('coroutineIsolate preserves payload return values', () => {
  const artifact = obfuscate('return 71', { coroutineIsolate: true });
  const result = runLuau('local chunk=loadstring(' + JSON.stringify(artifact) + ') print(chunk())');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trim(), '71');
});

test('coroutineIsolate works with hybrid loading', () => {
  const artifact = obfuscate('return 71', { hybrid: true, coroutineIsolate: true });
  const result = runLuau('local function entry(...) ' + artifact + ' end; print(entry())');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trim(), '71');
});
