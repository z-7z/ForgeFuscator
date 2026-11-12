const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');
const NL = String.fromCharCode(10);
const BANNER = '-- ForgeFuscator ( Your Dumper Detect [ v1.0 ] )';

function run(source, timeout) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dumper-guard-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: timeout || 120000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('dumperGuard defaults off and ships in the max and roblox levels', () => {
  assert.equal(defaults.dumperGuard, false);
  assert.equal(normalizeOptions({}).dumperGuard, false);
  assert.equal(normalizeOptions({ protection: 'max' }).dumperGuard, true);
  assert.equal(normalizeOptions({ protection: 'roblox' }).dumperGuard, true);
});

test('dumper accounts never ship as plaintext and quiet hosts stay quiet', () => {
  const code = obfuscate('print("dguard")', { dumperGuard: true });
  assert.ok(!code.includes('Kaelthorne_7'));
  assert.ok(!code.includes('Player4829'));
  const r = run(code);
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.ok((r.stdout || '').includes('dguard'));
  assert.ok(!(r.stdout || '').includes('Dumper Detect'));
});

test('known dumper accounts get the banner and crash the sandbox', () => {
  for (const name of ['Kaelthorne_7', 'Player4829']) {
    const code = obfuscate('print("payload")', { dumperGuard: true });
    const stub = 'local game={Players={LocalPlayer={Name="' + name + '"}}}' + NL;
    const r = run(stub + code, 4000);
    assert.ok((r.stdout || '').includes(BANNER), name + ': banner missing');
    assert.ok(!(r.stdout || '').includes('payload'), name + ': payload must never run for a dumper');
    const crashed = r.status === null || r.status !== 0 || r.signal || r.error;
    assert.ok(crashed, name + ': sabotage loop must not let the sandbox exit cleanly');
  }
});

test('a real player name never triggers the banner', () => {
  const code = obfuscate('print("normal-player")', { dumperGuard: true });
  const stub = 'local game={Players={LocalPlayer={Name="RealPlayer123"}}}' + NL;
  const r = run(stub + code);
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.ok((r.stdout || '').includes('normal-player'));
  assert.ok(!(r.stdout || '').includes('Dumper Detect'));
});

test('v3.13.34: dumperGuard leaves no plaintext guard fingerprints in the artifact', () => {
  const builds = [obfuscate('print("dgfp")', { dumperGuard: true, seed: 'dgfp-a' }), obfuscate('print("dgfp")', { dumperGuard: true, seed: 'dgfp-b' }), obfuscate('print("dgfp")', { dumperGuard: true })];
  for (const code of builds) {
    for (const fingerprint of ['Dumper Detect', 'Your Dumper', 'LocalPlayer', 'Kaelthorne_7', 'Player4829']) {
      assert.ok(!code.includes(fingerprint), 'artifact leaks guard fingerprint: ' + fingerprint);
    }
  }
});

test('v3.13.29 (E98): traceResistant + randomVM + VM functions falls back and runs', () => {
  const source = 'local f=function(a) return a*2 end print(f(21))';
  for (let k = 0; k < 3; k++) {
    const r = run(obfuscate(source, { randomVM: true, traceResistant: true, seed: 'e98-' + k }));
    assert.equal(r.status, 0, 'seed e98-' + k + ': ' + (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, '42' + NL);
  }
});

test('v3.13.29: antiLogger probe constants vary per build', () => {
  const sentinels = new Set();
  for (let k = 0; k < 4; k++) {
    const code = obfuscate('print("fp")', { antiLogger: true, seed: 'fp-' + k });
    const m = code.match(/string\.rep\(string\.char\((\d+)\),64\)/);
    assert.ok(m, 'sentinel probe missing');
    sentinels.add(m[1]);
    assert.ok(!code.includes('[session] token:'));
  }
  assert.ok(sentinels.size > 1, 'sentinel byte is a fixed fingerprint');
});

test('v3.13.29: canary decoys keep randomVM builds running (regression)', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  for (let k = 0; k < 3; k++) {
    const r = run(obfuscate(source, { randomVM: true, decoys: true, seed: 'canary-' + k }));
    assert.equal(r.status, 0, 'seed canary-' + k + ': ' + (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, '42' + NL);
  }
});
