const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const rng = require('../server/core/rng');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const { tool } = require('../server/core/tools');
function runRaw(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-iso-'));
  try {
    const file = path.join(dir, 'a.luau');
    fs.writeFileSync(file, source);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function runArtifact(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-art-'));
  try {
    const file = path.join(dir, 'a.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const sources = [
  ['local a=6 local b=7 print(a*b)', '42'],
  ['local s=0 for i=1,10 do s=s+i end print(s)', '55'],
  ['local t = { "a", "b" } print(t[2])', 'b'],
];
test('isolated emitVmSource sweep, 100 seeds x 2 TR modes', () => {
  const failures = [];
  for (let seed = 1; seed <= 100; seed++) {
    for (const tr of [false, true]) {
      for (const [src, expect] of sources) {
        rng.setBuildSeed(String(seed));
        const program = compileVmProgram(src);
        if (program === null) { rng.clearBuildSeed(); continue; }
        const profile = buildProfile(rng);
        const bytes = serializeProgram(program, profile);
        const emitted = emitVmSource(bytes, profile, program.varCount, tr, program.globals, program.functions);
        rng.clearBuildSeed();
        const result = runRaw(emitted);
        if (result.status !== 0 || String(result.stdout).trim() !== expect) {
          failures.push({ seed, tr, src: src.slice(0, 12), err: String(result.stderr || result.stdout || '').slice(0, 150),
            opcodes: JSON.stringify(profile.opcode), decoys: JSON.stringify(profile.decoys),
            maskSeed: profile.maskSeed, circuit: JSON.stringify(profile.maskCircuit),
            nBytes: bytes.length, hex: bytes.toString('hex').slice(0, 200) });
        }
      }
    }
  }
  assert.equal(failures.length, 0, 'FAILCOUNT=' + failures.length + ' FIRST=' + JSON.stringify(failures[0] || null).slice(0, 1600));
});
test('obfuscate randomVM-only seeded sweep 1..30', () => {
  const failures = [];
  for (let seed = 1; seed <= 30; seed++) {
    for (const [src, expect] of sources) {
      try {
        const code = obfuscate(src, { randomVM: true, seed: String(seed) });
        const result = runArtifact(code);
        if (result.status !== 0 || String(result.stdout).trim() !== expect) failures.push('seed=' + seed + ' ' + src.slice(0, 10) + ' :: ' + String(result.stderr || result.stdout || '').slice(0, 120));
      } catch (err) { failures.push('seed=' + seed + ' BUILD ' + String(err && err.message).slice(0, 120)); }
    }
  }
  assert.equal(failures.length, 0, failures.slice(0, 5).join(' ; '));
});