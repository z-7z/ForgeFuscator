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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anti-hook-hardening-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('antiHook is off by default and included in the max level', () => {
  assert.equal(defaults.antiHook, false);
  assert.equal(normalizeOptions({}).antiHook, false);
  assert.equal(normalizeOptions({ protection: 'max' }).antiHook, true);
});

test('robloxMode still forces the guard off (v3.13.25 keeps the roblox rule)', () => {
  const code = obfuscate('print("rb")', { antiHook: true, robloxMode: true });
  assert.ok(!code.includes('Runtime reference changed'));
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.ok((result.stdout || '').includes('rb'));
});

test('hardened guard leaves no fixed probe constants in the artifact', () => {
  for (const seed of ['ah-hard-1', 'ah-hard-2']) {
    const code = obfuscate('print("ok")', { antiHook: true, seed });
    assert.ok(!code.includes('305419896'), 'old fixed buffer probe word still present');
    const result = run(code);
    assert.equal(result.status, 0, (result.stderr || '') + (result.stdout || ''));
    assert.ok((result.stdout || '').includes('ok'));
  }
});

test('different seeds produce different hardened guards and both run clean', () => {
  const a = obfuscate('print("ok")', { antiHook: true, seed: 'ah-diff-a' });
  const b = obfuscate('print("ok")', { antiHook: true, seed: 'ah-diff-b' });
  assert.notEqual(a, b);
  for (const code of [a, b]) {
    const result = run(code);
    assert.equal(result.status, 0, (result.stderr || '') + (result.stdout || ''));
  }
});

test('seeded hardened builds replay their structure and run clean', () => {
  const builds = [
    obfuscate('print("ok")', { antiHook: true, seed: 'ah-replay' }),
    obfuscate('print("ok")', { antiHook: true, seed: 'ah-replay' }),
  ];
  for (const code of builds) {
    const result = run(code);
    assert.equal(result.status, 0, (result.stderr || '') + (result.stdout || ''));
    assert.ok((result.stdout || '').includes('ok'));
  }
});

test('wrapped runtime function is still detected after hardening', () => {
  const prefix='local env=getfenv();local s=table.clone(string);local original=s.byte;s.byte=function(...) return original(...) end;setfenv(1,setmetatable({string=s},{__index=env}));';
  const r = run(prefix + obfuscate('print("executed")', { antiHook: true }));
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /Runtime hook detected/);
});

test('plain builds stay without the guard', () => {
  const code = obfuscate('print("ok")', {});
  assert.ok(!code.includes('Runtime hook detected'));
  assert.ok(!code.includes('Runtime reference changed'));
});
