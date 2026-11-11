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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-generic-for-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-forin' });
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

// v3.13.22: generic for `for k, v in pairs(t) / ipairs(t) / next, t` enters
// the Random VM via two new opcodes: CALL_TUPLE (the final explist call
// contributes its full iterator triple) and FOR_IN (stateful per-iteration
// step over hidden iterator registers with a masked exit jump).
test('pairs iteration runs in the VM', () => {
  assertRuns('local t = { a = 1 }\nfor k, v in pairs(t) do\nprint("pairs", k, v)\nend', 'pairs', 'pairs');
});

test('ipairs preserves order in the VM', () => {
  assertRuns('local t = { "one", "two", "three" }\nlocal out = "R:"\nfor i, v in ipairs(t) do\nout = out .. i .. v\nend\nprint("ipairs", out)', 'ipairs order', 'R:1one2two3three');
});

test('single-variable generic for runs in the VM', () => {
  assertRuns('local t = { x = 5 }\nfor k in pairs(t) do\nprint("single", k)\nend', 'single var', 'x');
});

test('next, t iterator form runs in the VM', () => {
  assertRuns('local t = { y = 9 }\nfor k in next, t do\nprint("next", k)\nend', 'next form', 'y');
});

test('three-variable generic for receives nil in the VM', () => {
  assertRuns('local t = { z = 2 }\nfor k, v, extra in pairs(t) do\nprint("tri", k, v, extra)\nend', 'three vars', 'z');
});

test('break exits generic for in the VM', () => {
  assertRuns('local t = { 10, 20, 30 }\nlocal n = 0\nfor i, v in ipairs(t) do\nn = n + 1\nif v == 20 then\nbreak\nend\nend\nprint("brk", n)', 'break', '2');
});

test('nested generic for runs in the VM', () => {
  assertRuns('local rows = { { n = 1 }, { n = 2 } }\nlocal sum = 0\nfor _, row in pairs(rows) do\nfor k, v in pairs(row) do\nsum = sum + v\nend\nend\nprint("nest", sum)', 'nested', '3');
});

test('generic for runs inside VM functions', () => {
  assertRuns('local function count(t)\nlocal n = 0\nfor k, v in pairs(t) do\nn = n + 1\nend\nreturn n\nend\nprint("fn", count({ a = 1, b = 2, c = 3 }))', 'fn for-in', '3');
});

test('generalized iteration without a call still falls back', () => {
  // `for i, v in t` has no iterator call to widen, and a call mixed into a
  // multi-expression explist is rejected, so both stay outside the subset.
  assert.equal(compileVmProgram('local t = { 1, 2, 3 }\nfor i, v in t do\nprint("fb", i, v)\nend'), null);
  assert.equal(compileVmProgram('local function f()\nreturn next, { x = 1 }\nend\nfor k in next, f() do\nprint(k)\nend'), null);
});

test('generic for trace-resistant emission keeps the single-table property', () => {
  const source = 'local t = { q = 7 }\nfor k, v in pairs(t) do\nprint("tr", k, v)\nend';
  const emission = emitSeededVm(source, 'vm-forin-tr-locals', true);
  assert.equal((emission.match(/\blocal\b/g) || []).length, 5, 'trace-resistant VM must keep exactly five locals (the v3.13.31 morph circuit adds one)');
});

test('generic for runs in trace-resistant builds', () => {
  const source = 'local t = { q = 7 }\nfor k, v in pairs(t) do\nprint("tr", k, v)\nend';
  assert.notEqual(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, traceResistant: true, seed: 'vm-forin-tr' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes('tr'), result.stdout);
});

test('generic for VM emission is deterministic under seed', () => {
  const source = 'local t = { 1, 2 }\nfor k, v in ipairs(t) do\nprint(k, v)\nend';
  assert.equal(emitSeededVm(source, 'vm-forin-det'), emitSeededVm(source, 'vm-forin-det'));
});
