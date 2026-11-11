const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
const NL = String.fromCharCode(10);

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-bundle-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const CHACHA = ['1634760805', '857760878', '2036477234', '1797285236'];
const LABELS = ['LUAU-DOUBLE-V2', 'LUAU-TRIPLE-V3', 'LUAU-CHUNK-HKDF-v2', 'LUAU-VM:3'];

test('v3.13.28: ChaCha20 constants and layer labels are hidden from artifacts', () => {
  const combos = [
    {},
    { doubleEncryption: true },
    { tripleEncryption: true },
    { doubleEncryption: true, tripleEncryption: true },
    { hideVM: true, doubleEncryption: true, tripleEncryption: true, compress: true },
    { protection: 'max' },
  ];
  for (const options of combos) {
    const code = obfuscate('print("bundle-ok")', options);
    for (const c of CHACHA) assert.ok(!code.includes(c), 'visible chacha constant: ' + c);
    for (const l of LABELS) assert.ok(!code.includes(l), 'visible layer label: ' + l);
  }
});

test('v3.13.28: both inner layers run with a per-build wrap order', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  for (let k = 0; k < 6; k++) {
    const r = run(obfuscate(source, { doubleEncryption: true, tripleEncryption: true, seed: 'bundle-' + k }));
    assert.equal(r.status, 0, 'seed bundle-' + k + ': ' + (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, '42' + NL);
  }
});

test('v3.13.28: antiLogger averaged timing probe stays quiet on a clean host', () => {
  const r = run(obfuscate('print("clean-host")', { antiLogger: true }));
  assert.equal(r.status, 0, (r.stderr || r.stdout || '').slice(0, 300));
  assert.ok((r.stdout || '').includes('clean-host'));
});

test('v3.13.28: security audit keeps a full score with the extended constant scan', () => {
  const { runAudit } = require('../tools/security-audit');
  for (const options of [{}, { doubleEncryption: true, tripleEncryption: true }, { protection: 'max' }]) {
    const report = runAudit('local s="bundle-audit" print(#s)', options);
    for (const c of report.checks) if (c.pass === false) assert.fail(c.name + ': ' + c.detail);
    assert.equal(report.score, 1);
  }
});
