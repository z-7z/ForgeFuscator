const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate, obfuscateKdfSource, obfuscateAeadSource } = require('../server/core/obfuscator');
const buildRng = require('../server/core/rng');
const { tool } = require('../server/core/tools');

const NL = String.fromCharCode(10);

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfp-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// The masked value tables are per-build random numbers; only the cipher
// structure is fingerprint-relevant, so the numeric table literals are
// blanked before the fingerprint scan.
const structural = (source) => source.replace(/\{[\d,]+\}/g, '{}');

test('v3.13.40: SHA-256 rotations and HMAC pads never ship in the kdf source', () => {
  const fingerprints = ['rol(x,25)', 'rol(x,14)', 'rshift(x,3)', 'rol(y,15)', 'rol(y,13)', 'rshift(y,10)', 'rol(e,26)', 'rol(e,21)', 'rol(e,7)', 'rol(a,30)', 'rol(a,19)', 'rol(a,10)', 'bxor(v,54)', 'bxor(v,92)'];
  buildRng.setBuildSeed('cfp-kdf');
  try {
    const source = structural(obfuscateKdfSource());
    for (const f of fingerprints) assert.ok(!source.includes(f), 'kdf fingerprint leaked: ' + f);
    assert.ok(source.includes('kr[1]'), 'masked rotation slots must be present');
  } finally { buildRng.clearBuildSeed(); }
});

test('v3.13.40: ChaCha rotations and Poly1305 limb constants never ship in the aead source', () => {
  const fingerprints = ['rol(bxor(w[d],w[a]),16)', 'rol(bxor(w[b],w[c]),12)', 'rol(bxor(w[d],w[a]),8)', 'rol(bxor(w[b],w[c]),7)', 'band(rb[i],15)', 'band(rb[i],252)', 'bit/13', 'bit%13', '8192', '8191', '8187', 'carry*5', 'v*=5', '2^(13-shift)'];
  buildRng.setBuildSeed('cfp-aead');
  try {
    const source = structural(obfuscateAeadSource());
    for (const f of fingerprints) assert.ok(!source.includes(f), 'aead fingerprint leaked: ' + f);
    assert.ok(source.includes('ac[1]'), 'masked constant slots must be present');
  } finally { buildRng.clearBuildSeed(); }
});

test('v3.13.40: masked kdf/aead keep every build path running', () => {
  const combos = [
    {},
    { seed: 'cfp-seeded' },
    { antiDumper: true, traceResistant: true, decoys: true, compress: true },
    { hideVM: true, traceResistant: true },
    { quadrupleEncryption: true, tripleEncryption: true, doubleEncryption: true, compress: true },
  ];
  for (const options of combos) {
    const code = obfuscate('local n=2+3 print(n)', options);
    const result = runLuau(code);
    assert.equal(result.status, 0, JSON.stringify(options) + ': ' + (result.stderr || '').slice(0, 400));
    assert.equal(result.stdout, '5' + NL);
  }
});
