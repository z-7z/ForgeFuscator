const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const rng = require('../server/core/rng');
const { tool } = require('../server/core/tools');
const NL = String.fromCharCode(10);
const Q = String.fromCharCode(34);
function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stealth-msg-'));
  try {
    const file = path.join(dir, 'run.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test('v3.13.39: VM dispatch error text never ships as plaintext, plain and TR', () => {
  for (const tr of [false, true]) {
    rng.setBuildSeed('e91-stealth');
    const program = compileVmProgram('local a=2 a=a*21 print(a)');
    const profile = buildProfile(rng);
    const bytes = serializeProgram(program, profile);
    const source = emitVmSource(bytes, profile, program.varCount, tr, program.globals);
    rng.clearBuildSeed();
    assert.ok(!source.includes('E91'), 'the E91 code must not ship');
    assert.ok(!source.includes('invalid VM instruction'), 'the message must not ship');
    if (tr) assert.equal((source.match(/local /g) || []).length, 5, 'TR local budget unchanged');
    const r = runLuau(source);
    assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, '42' + NL);
  }
});
test('v3.13.39: corrupted stream still raises the exact E91 text', () => {
  rng.setBuildSeed('e91-identity');
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(rng);
  const bytes = Buffer.from(serializeProgram(program, profile));
  rng.clearBuildSeed();
  const claimed = new Set([...Object.values(profile.opcode), ...profile.decoys]);
  let raw = 0;
  for (let c = 1; c <= 255; c++) { if (!claimed.has(c)) { raw = c; break; } }
  assert.ok(raw > 0, 'the pool must leave unused codes');
  let maskState = profile.maskSeed >>> 0;
  let morphState = (profile.morphSeed || 0) >>> 0;
  const rotA = profile.rotA || 5;
  maskState = (Math.imul(maskState, 1664525) + 1013904223) >>> 0;
  morphState = (Math.imul(morphState, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0;
  const t = ((raw ^ (morphState & 255)) + (maskState & 255)) & 255;
  bytes[0] = ((t >>> rotA) | (t << (8 - rotA))) & 255;
  const source = emitVmSource(bytes, profile, program.varCount, false, program.globals);
  assert.ok(!source.includes('E91'));
  const r = runLuau(source);
  assert.notEqual(r.status, 0, 'corrupted stream must fail');
  assert.match(r.stderr, /E91: invalid VM instruction/);
});
test('v3.13.39: AEAD engine messages never ship as plaintext', () => {
  const builds = [
    obfuscate('print(' + Q + 's1' + Q + ')', { seed: 'sm-1' }),
    obfuscate('print(' + Q + 's2' + Q + ')', { protection: 'max', seed: 'sm-2' }),
    obfuscate('print(' + Q + 's3' + Q + ')', { randomVM: true, traceResistant: true, seed: 'sm-3' }),
  ];
  for (const code of builds) {
    assert.ok(!code.includes('Authentication failed'), 'AEAD auth message leaked');
    assert.ok(!code.includes('Invalid envelope'), 'AEAD envelope message leaked');
  }
  const r = runLuau(builds[0]);
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.equal(r.stdout, 's1' + NL);
});
