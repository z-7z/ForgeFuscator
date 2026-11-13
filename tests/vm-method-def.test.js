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

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-method-def-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-method-def' });
  const result = run(code);
  assert.equal(result.status, 0, label + '\n' + (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes(needle), label + ' output: ' + result.stdout);
}

function emitSeededVm(source, seed, traceResistant) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, 'source must be inside the VM subset');
  buildRng.setBuildSeed(seed);
  try {
    const profile = buildProfile(buildRng);
    const bytes = serializeProgram(program, profile);
    return emitVmSource(bytes, profile, program.varCount, !!traceResistant, program.globals, program.functions);
  } finally { buildRng.clearBuildSeed(); }
}

// v3.13.24: function a.b:c(...) end is sugar for a.b.c = function(self, ...)
// and enters the Random VM with no new opcodes: the object chain evaluates
// onto the stack, the final name becomes the SET_PROP key, and the body
// compiles through the existing function machinery with the implicit
// 'self' parameter.
test('method definition binds self and runs in the VM', () => {
  assertRuns('local t = { tag = 7 }\nfunction t:show(x)\nprint("m", self.tag, x)\nend\nt:show(3)', 'basic method', 'm\t7\t3');
});

test('dot definition is a plain field function', () => {
  assertRuns('local t = { }\nfunction t.twice(x)\nreturn x * 2\nend\nprint("d", t.twice(21))', 'dot form', 'd\t42');
});

test('chained method definition stores into the nested table', () => {
  assertRuns('local m = { box = {} }\nfunction m.box:add(v)\nself.sum = (self.sum or 0) + v\nend\nm.box:add(5)\nm.box:add(7)\nprint("s", m.box.sum)', 'nested chain', 's\t12');
});

test('method with a numeric for loop runs in the VM', () => {
  assertRuns('local t = {}\nfunction t:total(n)\nlocal s = 0\nfor i = 1, n do\ns = s + i\nend\nreturn s\nend\nprint("f", t:total(4))', 'loop body', 'f\t10');
});

test('method calls another method through self', () => {
  assertRuns('local t = {}\nfunction t:base()\nreturn 5\nend\nfunction t:wrap()\nreturn self:base() * 2\nend\nprint("w", t:wrap())', 'self chain', 'w\t10');
});

test('method defined inside a VM function', () => {
  assertRuns('local function make()\nlocal t = {}\nfunction t:v()\nreturn 9\nend\nreturn t\nend\nlocal obj = make()\nprint("i", obj:v())', 'def inside fn', 'i\t9');
});

test('method with multiple parameters', () => {
  assertRuns('local t = {}\nfunction t:sum2(a, b)\nreturn a + b\nend\nprint("p", t:sum2(3, 4))', 'multi params', 'p\t7');
});

test('method bodies capturing parent locals enter the VM (v3.13.42)', () => {
  // v3.13.42: parent-local references become captures (upvalue-by-reference
  // through the parent register file), so this now compiles instead of
  // falling back.
  const program = compileVmProgram('local x = 1\nfunction t:m() return x end');
  assert.notEqual(program, null);
  assert.equal(program.functions.length, 1);
  assert.equal(program.functions[0].captures.length, 1);
  assert.equal(program.functions[0].captures[0].name, 'x');
});

test('double colon chain still falls back', () => {
  assert.equal(compileVmProgram('local t = {}\nfunction t:a:b() print(1) end'), null);
});

test('empty method body still falls back', () => {
  assert.equal(compileVmProgram('local t = {}\nfunction t:m() end'), null);
});

test('method def trace-resistant emission keeps the single-table property', () => {
  // The outer chunk keeps its five locals (v3.13.31 adds the second morph
  // circuit); each VM function body adds one nested emission (scatter
  // table + mask circuit + morph circuit + state table + reader + the
  // local function wrapper), so one method definition totals eleven.
  const source = 'local t = { }\nfunction t.twice(x)\nreturn x * 2\nend\nprint("d", t.twice(21))';
  const emission = emitSeededVm(source, 'vm-method-def-tr-locals', true);
  assert.equal((emission.match(/\blocal\b/g) || []).length, 11, 'trace-resistant VM must keep the interpreter state inside tables');
});

test('method defs run in trace-resistant emission, dot and colon forms', () => {
  // Direct emission run (the style of the v3.13.10 VM-function tests):
  // trace-resistant method definitions execute correctly in luau. The
  // full-pipeline obfuscate()+traceResistant combination with VM functions
  // is a separate, pre-existing coverage gap on main and is not asserted
  // here.
  const cases = [["dot", 'local t = { }\nfunction t.twice(x)\nreturn x * 2\nend\nprint("d", t.twice(21))'], ['colon', 'local t = { }\nfunction t:twice(x)\nreturn x * 2\nend\nprint("d", t:twice(21))']];
  for (const [label, source] of cases) {
    const emission = emitSeededVm(source, 'vm-method-def-tr-run', true);
    assert.ok(!emission.includes(String.fromCharCode(10)), 'single-line emission');
    const result = run(emission);
    assert.equal(result.status, 0, label + '\n' + (result.stderr || result.stdout || '').slice(0, 800));
    assert.ok((result.stdout || '').includes('d\t42'), label + ' output: ' + result.stdout);
  }
});

test('method def VM emission is deterministic under seed', () => {
  const source = 'local t = { }\nfunction t.twice(x)\nreturn x * 2\nend\nprint("d", t.twice(21))';
  assert.equal(emitSeededVm(source, 'vm-method-def-det'), emitSeededVm(source, 'vm-method-def-det'));
});
