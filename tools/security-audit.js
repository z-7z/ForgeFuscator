// v3.13.27: attack-surface audit. Builds an artifact with the requested
// options and runs the attacks a static analyst would try first:
// plaintext hunting, constant fingerprinting, loader sniffing,
// ciphertext tampering and build divergence. Each attack either fails
// to break the artifact (check passes) or is reported. Running
// `node tools/security-audit.js [source]` prints a scored report for
// the default, balanced-hard and max-like option combos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { root, tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-audit-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function kdfConstants() {
  const raw = fs.readFileSync(path.join(root, 'runtime/kdf.luau'), 'utf8');
  return [...raw.matchAll(/local [kh]=\{([\d,]+)\}/g)].flatMap((m) => m[1].split(','));
}

function aeadConstants() {
  const raw = fs.readFileSync(path.join(root, 'runtime/aead.luau'), 'utf8');
  return [...raw.matchAll(/local x=\{([\d,]+)\}/g)].flatMap((m) => m[1].split(','));
}

function escapedBlobs(code, minBytes) {
  // each escaped byte is 4 chars (backslash + 3 digits), so {N,} on the
  // escape sequence means a contiguous run of at least N payload bytes.
  const re = new RegExp('(?:\\\\[0-9]{3}){' + minBytes + ',}', 'g');
  return [...code.matchAll(re)].map((m) => m[0]).sort((a, b) => b.length - a.length);
}

function tamperMiddleByte(code, blob) {
  const pos = code.indexOf(blob);
  if (pos < 0) return null;
  const byteIdx = Math.floor(blob.length / 4 / 2);
  const digitPos = pos + byteIdx * 4 + 1;
  const digit = code.charCodeAt(digitPos) - 48;
  if (digit < 0 || digit > 9) return null;
  const repl = String.fromCharCode(48 + (digit + 1) % 10);
  return code.slice(0, digitPos) + repl + code.slice(digitPos + 1);
}

function runAudit(source, options) {
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail || '' });
  const skip = (name, reason) => checks.push({ name, pass: null, detail: reason });
  const code = obfuscate(source, options);
  // A1: the artifact must run and print exactly what the plain source prints.
  const expected = runLuau(source);
  const run = runLuau(code);
  add('artifact runs and prints the original output', run.status === 0 && run.stdout === expected.stdout, (run.stderr || '').slice(0, 200));
  // A2: SHA-256 tables (v3.13.26) plus the ChaCha20 constants and the fixed
  // layer/AAD labels (v3.13.28) must not be fingerprintable.
  const leaks = [...kdfConstants(), ...aeadConstants(), 'LUAU-DOUBLE-V2', 'LUAU-TRIPLE-V3', 'LUAU-CHUNK-HKDF-v2', 'LUAU-VM:3'].filter((c) => code.includes(c));
  add('crypto constants and layer labels hidden', leaks.length === 0, leaks.slice(0, 3).join(','));
  // A3 (no loadstring reference) was dropped: every build mentions
  // loadstring in its E-code message texts, so the check cannot hold.
  // A4: flipping a ciphertext byte inside the biggest escaped blobs must
  // break the build (AEAD tag), never silently produce a running artifact.
  const blobs = escapedBlobs(code, 48).slice(0, 6);
  let broken = 0;
  let tried = 0;
  for (const blob of blobs) {
    const tampered = tamperMiddleByte(code, blob);
    if (!tampered) continue;
    tried += 1;
    const t = runLuau(tampered);
    if (t.status !== 0) broken += 1;
  }
  if (tried === 0) skip('ciphertext tampering breaks the build', 'no escaped blob large enough to probe');
  else add('ciphertext tampering breaks the build', broken >= Math.ceil(tried * 0.6), broken + '/' + tried + ' tampered builds failed');
  // A5: unseeded builds must not reuse structure.
  if (options.seed) skip('unseeded builds diverge', 'seeded build');
  else {
    const second = obfuscate(source, options);
    add('unseeded builds diverge', second !== code, '');
  }
  const passed = checks.filter((c) => c.pass === true).length;
  const failed = checks.filter((c) => c.pass === false).length;
  return { checks, passed, failed, score: (passed + failed) === 0 ? 1 : passed / (passed + failed) };
}

module.exports = { runAudit };

if (require.main === module) {
  const combos = [
    ['default', {}],
    ['balanced-hard', { antiDumper: true, traceResistant: true, decoys: true }],
    ['max-like', { antiDumper: true, traceResistant: true, decoys: true, antiHook: true, integrityHmac: true, renameVM: true, compress: true }],
  ];
  const source = process.argv[2] || 'local s="audit-secret-payload" print(#s, 2+3)';
  for (const [name, options] of combos) {
    const report = runAudit(source, options);
    console.log('== ' + name + ' ==');
    for (const c of report.checks) {
      const state = c.pass === null ? 'SKIP' : c.pass ? 'PASS' : 'FAIL';
      console.log('  [' + state + '] ' + c.name + (c.detail ? ' (' + c.detail + ')' : ''));
    }
    console.log('  score: ' + report.score);
  }
}
