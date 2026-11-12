const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tool } = require('../server/core/tools');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource, OPS } = require('../server/core/custom-vm');
const buildRng = require('../server/core/rng');

const NL = String.fromCharCode(10);
const VM_SRC = 'local s=0 for i=1,4 do s=s+i end local t={tag=7} function t:show(x) print(self.tag+x) end t:show(3) while s>0 do s=s-2 end print(s)';
const VM_EXPECT = '10' + NL + '0' + NL;

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vmopaque-'));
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
    const opRot = buildRng.randomInt(0, 254);
    const regRot = buildRng.randomInt(0, 249);
    const bytes = serializeProgram(program, profile, opRot, regRot);
    return emitVmSource(bytes, profile, program.varCount, !!tr, program.globals, program.functions, undefined, opRot, regRot);
  } finally {
    buildRng.clearBuildSeed();
  }
}

test('v3.13.30: opaque dual-path dispatch stays correct (plain + TR)', () => {
  for (const tr of [false, true]) {
    const source = emitSeeded(VM_SRC, 'opaque-' + tr, tr);
    assert.ok(!source.includes(NL));
    assert.ok(!source.includes(' elseif '));
    assert.ok(!source.includes('table.concat('), 'the masked program must never be reassembled into one string');
    // v3.13.39: the E91 text no longer ships verbatim (it is rebuilt from
    // per-build opaque byte expressions and stored next to the globals
    // table), so the full-tree proof counts the leaf raise sites instead:
    // every arm of both trees still ends in exactly one error() call.
    const leaves = (source.match(/error\(/g) || []).length;
    assert.ok(leaves >= 2 * OPS.length, 'both dispatch paths must carry full trees, got ' + leaves);
    const result = runLuau(source);
    assert.equal(result.status, 0, (result.stderr || '').slice(0, 400));
    assert.equal(result.stdout, VM_EXPECT);
  }
});

test('v3.13.30: per-function opcode/register rotation keeps programs correct', () => {
  const src = 'local function add(a,b) return a+b end local function mul(a,b) return a*b end local function fact(n) if n<=1 then return 1 end return n*fact(n-1) end print(add(2,3)) print(mul(6,7)) print(fact(5))';
  for (let k = 0; k < 3; k++) {
    const code = obfuscate(src, { randomVM: true, seed: 'rot-' + k });
    const result = runLuau(code);
    assert.equal(result.status, 0, 'seed rot-' + k + ': ' + (result.stderr || '').slice(0, 400));
    assert.equal(result.stdout, '5' + NL + '42' + NL + '120' + NL);
  }
});

test('v3.13.30: rotated streams diverge from unrotated serialization', () => {
  buildRng.setBuildSeed('rot-diverge');
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(buildRng);
  const plain = serializeProgram(program, profile);
  const rotated = serializeProgram(program, profile, 40, 17);
  buildRng.clearBuildSeed();
  assert.equal(plain.length, rotated.length);
  assert.notEqual(plain.toString('hex'), rotated.toString('hex'));
});

test('v3.13.30: lazy pieces read directly, seeded replay stable', () => {
  const a = emitSeeded(VM_SRC, 'pieces-a', true);
  assert.equal(a, emitSeeded(VM_SRC, 'pieces-a', true), 'same seed must replay');
  assert.notEqual(a, emitSeeded(VM_SRC, 'pieces-b', true));
  const result = runLuau(a);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 400));
  assert.equal(result.stdout, VM_EXPECT);
});

test('v3.13.30: e2e randomVM builds with TR/decoys/compress stay green', () => {
  for (let k = 0; k < 4; k++) {
    const code = obfuscate(VM_SRC, { randomVM: true, traceResistant: k % 2 === 1, decoys: true, compress: k % 3 === 0, seed: 'opq-' + k });
    const result = runLuau(code);
    assert.equal(result.status, 0, 'seed opq-' + k + ': ' + (result.stderr || '').slice(0, 400));
    assert.equal(result.stdout, VM_EXPECT);
  }
});
