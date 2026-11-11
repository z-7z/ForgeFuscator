const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const rng = require('../server/core/rng');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
// v3.13.32 (E98 bisect): a diagnostic matrix for the suspected
// traceResistant + randomVM + VM-functions failure ("mul on nil").
// The direct emitVmSource tests that pass today all use opRot=0/regRot=0;
// obfuscate() draws per-build rotations, so every shape here is emitted with
// rotations exactly like the real pipeline, plus a full-pipeline pass that
// opts out of the e98Suspect fallback through OBFUSCATOR_E98_BISECT=1.
const NL = String.fromCharCode(10);
function runLuau(source, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-e98-'));
  try {
    const file = path.join(dir, (name || 'main') + '.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const SHAPES = [
  ['simple-mul', 'local function f(x) return x*3 end print(f(14))', '42'],
  ['two-params', 'local function g(a,b) return a+b end print(g(20,22))', '42'],
  ['capture', 'local c=40 local function h() return c+2 end print(h())', '42'],
  ['self-recursive', 'local function r(n) if n<1 then return 0 end return n+r(n-1) end print(r(9))', '45'],
  ['call-chain', 'local function a(x) return x+1 end local function b(x) return a(x)*2 end print(b(20))', '42'],
  ['method-def', 'local t={} function t:m(v) return v*2 end print(t:m(21))', '42'],
  ['fn-in-table', 'local t={} t.f=function(x) return x+2 end print(t.f(40))', '42'],
  ['loop-in-fn', 'local function s(n) local a=0 for i=1,n do a=a+i end return a end print(s(4))', '10'],
  ['nested', 'local function o(x) local function i2(y) return y*2 end return i2(x)+1 end print(o(10))', '21'],
  ['early-return', 'local function e(x) if x>0 then return x end return 0 end print(e(42))', '42'],
];
const ROTS = [[0, 0], [77, 123], [199, 3]];
for (const [name, source, expected] of SHAPES) {
  test('e98 bisect direct emit ' + name, () => {
    rng.clearBuildSeed();
    const program = compileVmProgram(source);
    assert.notEqual(program, null, 'shape must be inside the VM subset');
    for (const [opRot, regRot] of ROTS) {
      const profile = buildProfile(rng);
      const bytes = serializeProgram(program, profile, opRot, regRot);
      const emission = emitVmSource(bytes, profile, program.varCount, true, program.globals, program.functions, undefined, opRot, regRot);
      const result = runLuau(emission, 'e98-' + name + '-' + opRot + '-' + regRot);
      assert.equal(result.status, 0, 'opRot=' + opRot + ' regRot=' + regRot + ': ' + String(result.stderr || result.stdout || '').slice(0, 400));
      assert.equal(result.stdout.trim(), expected, 'opRot=' + opRot + ' regRot=' + regRot);
    }
  });
}
for (const [name, source, expected] of SHAPES) {
  test('e98 bisect pipeline ' + name, () => {
    const prev = process.env.OBFUSCATOR_E98_BISECT;
    process.env.OBFUSCATOR_E98_BISECT = '1';
    let code = null;
    try {
      code = obfuscate(source, { randomVM: true, traceResistant: true, antiDumper: true });
    } finally {
      if (prev === undefined) delete process.env.OBFUSCATOR_E98_BISECT;
      else process.env.OBFUSCATOR_E98_BISECT = prev;
    }
    const result = runLuau(code, 'e98-pipe-' + name);
    assert.equal(result.status, 0, name + ': ' + String(result.stderr || result.stdout || '').slice(0, 500));
    assert.equal(result.stdout.trim(), expected, name);
  });
}
