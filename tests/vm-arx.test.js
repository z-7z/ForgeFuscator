const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const rng = require('../server/core/rng');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const { tool } = require('../server/core/tools');
const NL = String.fromCharCode(10);
function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-arx-'));
  try {
    const file = path.join(dir, 'run.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test('v3.13.38: byte stream decodes only through the ARX inverse', () => {
  rng.setBuildSeed('arx-dec');
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(rng);
  rng.clearBuildSeed();
  const bytes = serializeProgram(program, profile);
  let state = profile.maskSeed >>> 0;
  let mstate = (profile.morphSeed || 0) >>> 0;
  const rotA = profile.rotA || 5;
  const decoded = Array.from(bytes, b => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; mstate = (Math.imul(mstate, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0; const t2 = ((b << rotA) | (b >>> (8 - rotA))) & 255; const u = (t2 - (state & 255)) % 256; return (u ^ (mstate & 255)) & 255; });
  assert.equal(decoded[0], profile.opcode.PUSH_NUMBER);
  assert.equal(decoded[1], 1);
  assert.equal(decoded[2], 50);
  assert.equal(decoded[3], profile.opcode.STORE_VAR);
  // the old xor-only decode must NOT recover the stream
  let s2 = profile.maskSeed >>> 0, m2 = (profile.morphSeed || 0) >>> 0;
  const naive = Array.from(bytes, b => { s2 = (Math.imul(s2, 1664525) + 1013904223) >>> 0; m2 = (Math.imul(m2, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0; return b ^ (s2 & 255) ^ (m2 & 255); });
  assert.notDeepEqual(naive.slice(0, 4), decoded.slice(0, 4), 'xor-only decode must fail');
});
test('v3.13.38: rotA is drawn per build within 1..7', () => {
  const seen = new Set();
  for (let k = 0; k < 8; k++) { rng.setBuildSeed('arx-rot-' + k); const p = buildProfile(rng); rng.clearBuildSeed(); assert.ok(p.rotA >= 1 && p.rotA <= 7, 'rotA out of range: ' + p.rotA); seen.add(p.rotA); }
  assert.ok(seen.size >= 2, 'rotate amount must vary per build');
});
test('v3.13.38: decoy opcode arms are expanded and never collide with real opcodes', () => {
  rng.setBuildSeed('arx-dec2');
  const p = buildProfile(rng);
  rng.clearBuildSeed();
  assert.ok(p.decoys.length >= 6 && p.decoys.length <= 15, 'decoy arm count raised, got ' + p.decoys.length);
  const real = new Set(Object.values(p.opcode));
  for (const d of p.decoys) assert.ok(!real.has(d), 'decoy collides with a real opcode');
});
test('v3.13.38: emitted reader mixes rotate/add/xor, not xor-only', () => {
  rng.setBuildSeed('arx-emit');
  const program = compileVmProgram('local a=2 print(a)');
  const profile = buildProfile(rng);
  rng.clearBuildSeed();
  for (const tr of [false, true]) {
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals);
    assert.ok(source.includes('bit32.lshift(') && source.includes('bit32.rshift('), 'reader must rotate bytes');
    assert.ok(source.includes('%256'), 'reader must subtract the mask byte mod 256');
  }
});
test('v3.13.38: ARX stream runs end-to-end, plain and trace-resistant', () => {
  const source = 'local s=0 for i=1,20 do s=s+i end print(s)';
  for (const tr of [false, true]) {
    const code = obfuscate(source, { randomVM: true, traceResistant: tr, seed: 'arx-e2e-' + tr });
    const r = runLuau(code);
    assert.equal(r.status, 0, 'tr=' + tr + ': ' + (r.stderr || '').slice(0, 400));
    assert.equal(r.stdout, '210' + NL);
  }
});
test('v3.13.38: TR local budget unchanged by the ARX reader', () => {
  rng.setBuildSeed('arx-tr-locals');
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(rng);
  rng.clearBuildSeed();
  const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, true, program.globals);
  assert.equal((source.match(/local /g) || []).length, 5);
});
