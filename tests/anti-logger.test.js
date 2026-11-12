const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');

test('antiLogger is off by default and included in the max level', () => {
  assert.equal(defaults.antiLogger, false);
  assert.equal(normalizeOptions({}).antiLogger, false);
  assert.equal(normalizeOptions({ protection: 'max' }).antiLogger, true);
});

test('antiLogger emits the guard and normal builds stay without it', () => {
  const guarded = obfuscate('print("ok")', { antiLogger: true });
  const plain = obfuscate('print("ok")', {});
  assert.ok(!/[\r\n]/.test(guarded));
  // darklua renames locals (loggerHit is never literal in output); since
  // v3.13.37 the decoy prints are masked per build, so the artifact must
  // NOT carry the literal - the sentinel error call is the marker
  assert.ok(!guarded.includes('[session] token:'));
  assert.ok(guarded.includes('string.rep(string.char('));
  assert.ok(!plain.includes('loggerHit'));
});

test('antiLogger does not false-positive on a clean host', () => {
  const code = obfuscate('print("ok")', { antiLogger: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anti-logger-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok((result.stdout || '').includes('ok'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
