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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrity-hmac-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('integrityHmac defaults to off and is not part of any protection level', () => {
  assert.equal(defaults.integrityHmac, false);
  assert.equal(normalizeOptions({}).integrityHmac, false);
  for (const level of ['fast', 'balanced', 'max', 'roblox']) {
    assert.equal(normalizeOptions({ protection: level }).integrityHmac, false);
  }
  assert.throws(() => normalizeOptions({ integrityHmac: 'yes' }), /boolean/);
});

test('integrityHmac builds run clean and plain builds stay without it', () => {
  const guarded = obfuscate('print("ok")', { integrityHmac: true });
  const plain = obfuscate('print("ok")', {});
  assert.ok(!/[\r\n]/.test(guarded));
  assert.ok(!guarded.includes('E70:'));
  assert.ok(!plain.includes('E70:'));
  const result = run(guarded);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok((result.stdout || '').includes('ok'));
});

test('integrityHmac builds run clean under a fixed seed', () => {
  // Byte-equality is impossible by design: buildID, watermark, chunk salt,
  // nonces and tags stay CSPRNG per build even with --seed (the seed replays
  // the obfuscation structure only). Seeded builds must run clean instead.
  const builds = [
    obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' }),
    obfuscate('print("ok")', { integrityHmac: true, seed: 'ihmac-seed' }),
  ];
  for (const code of builds) {
    const result = run(code);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.ok((result.stdout || '').includes('ok'));
  }
});

test('a patched bootstrap state fails the sealed integrity check', () => {
  // With the runtime state chain disabled, the only remaining consumer of
  // the terminal state constant passed to the check is the sealed integrity
  // chunk: tampering with the value must abort the run with E70.
  const code = obfuscate('print("ok")', { integrityHmac: true, runtimeStateChain: false, seed: 'ihmac-tamper' });
  // The sealed integrity call is the only site shaped (stateSeed, terminalState,
  // table.concat(expectedOrder, ","), #expectedOrder, chunkBudget): anchor on
  // the full tail — the concat with the single-comma separator immediately
  // followed by the length operand and the budget — so unrelated table.concat
  // calls cannot match. darklua renames locals (so expectedOrder and the
  // chunkBudget local both surface as identifiers, never digits) and may
  // normalize the string quote style, so both single and double quotes are
  // accepted (backreference).
  const pattern = /(\d+),(\d+),table\.concat\([A-Za-z_][A-Za-z0-9_]*,(['"]),\3\),#[A-Za-z_][A-Za-z0-9_]*,[A-Za-z_][A-Za-z0-9_]*\)/g;
  const diag = [];
  diag.push('SITES=' + JSON.stringify([...code.matchAll(/table\.concat\([^)]*\)/g)].map(m => code.slice(Math.max(0, m.index - 130), m.index + 60))));
  const matches = [...code.matchAll(pattern)];
  diag.push('MATCHES=' + matches.length);
  let sawE70 = false;
  for (const m of matches) {
    const tampered = code.slice(0, m.index) + m[0].replace(/^(\d+),(\d+)/, (all, a, b) => a + ',' + (Number(b) + 1)) + code.slice(m.index + m[0].length);
    const result = run(tampered);
    diag.push('TAMPER status=' + result.status + ' err=' + (result.stderr || '').slice(0, 160).replace(/\s+/g, ' ') + ' out=' + (result.stdout || '').slice(0, 80));
    if ((result.stderr || '').includes('E70') || (result.stdout || '').includes('E70')) { sawE70 = true; break; }
  }
  assert.ok(sawE70, diag.join('\n'));
});
