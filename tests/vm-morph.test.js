const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const buildRng = require('../server/core/rng');
const { tool } = require('../server/core/tools');

const NL = String.fromCharCode(10);
const VM_SRC = 'local s=0 for i=1,4 do s=s+i end local t={tag=7} function t:show(x) print(self.tag+x) end t:show(3) while s>0 do s=s-2 end print(s)';
const VM_EXPECT = '10' + NL + '0' + NL;

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-morph-'));
  const file = path.join(dir, 'run.luau');
  fs.writeFileSync(file, code);
  try {
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
}

function emitSeeded(source, seed, tr) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null);
  buildRng.setBuildSeed(seed);
  try {
    const profile = buildProfile(buildRng);
    const bytes = serializeProgram(program, profile);
    return { profile, source: emitVmSource(bytes, profile, program.varCount, !!tr, program.globals, program.functions) };
  } finally { buildRng.clearBuildSeed(); }
}

test('v3.13.31: double morph stream runs correctly, plain and trace-resistant', () => {
  for (const tr of [false, true]) {
    const { source } = emitSeeded(VM_SRC, 'vm-morph-run' + (tr ? '-tr' : ''), tr);
    const result = runLuau(source);
    assert.equal(result.status, 0, ((result.stderr || '') + ' | ' + (result.stdout || '')).slice(0, 400));
    assert.equal(result.stdout, VM_EXPECT);
  }
});

test('v3.13.31: morph layer is a second independent LCG chain', () => {
  const { profile, source } = emitSeeded(VM_SRC, 'vm-morph-struct', false);
  assert.ok(profile.morphA && profile.morphA !== 1664525, 'morph multiplier must differ from the mask LCG');
  assert.ok(source.includes('*' + profile.morphA + '+'), 'emitted reader must advance the morph chain');
  assert.ok((source.match(/%4294967296/g) || []).length >= 4, 'two chains must both be present');
});

test('v3.13.31: scatter slots are wiped at halt/return', () => {
  const { source } = emitSeeded(VM_SRC, 'vm-morph-wipe', false);
  assert.ok((source.match(/=''/g) || []).length >= 4, 'HALT and RETURN arms must blank the scatter table');
  const result = runLuau(source);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 300));
  assert.equal(result.stdout, VM_EXPECT);
});

test('v3.13.31: numeric decoy arrays are mixed into the scatter table', () => {
  const { source } = emitSeeded(VM_SRC, 'vm-morph-camouflage', true);
  assert.ok(/=\{[0-9.]+,/.test(source), 'scatter table must contain numeric array decoys');
  const result = runLuau(source);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 300));
  assert.equal(result.stdout, VM_EXPECT);
});

test('v3.13.31: morph emission is deterministic under seed and stable e2e', () => {
  assert.equal(emitSeeded(VM_SRC, 'vm-morph-det', true).source, emitSeeded(VM_SRC, 'vm-morph-det', true).source);
  const code = obfuscate(VM_SRC, { randomVM: true, traceResistant: true, seed: 'vm-morph-e2e' });
  const result = runLuau(code);
  assert.equal(result.status, 0, ((result.stderr || '') + ' | ' + (result.stdout || '')).slice(0, 400));
  assert.equal(result.stdout, VM_EXPECT);
});
