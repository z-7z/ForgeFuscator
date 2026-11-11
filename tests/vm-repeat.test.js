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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-repeat-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-repeat' });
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

// v3.13.23: repeat ... until enters the Random VM with no new opcodes —
// the body compiles first, then the condition, and a single back-jumping
// JMP_IF_FALSE repeats the body while the condition is false. break binds
// to the loop's exit label and 'until' terminates the body block.
test('repeat until runs in the VM', () => {
  assertRuns('local i = 0\nrepeat\ni = i + 1\nuntil i >= 3\nprint("rp", i)', 'repeat', 'rp\t3');
});

test('repeat body runs at least once', () => {
  assertRuns('local n = 0\nrepeat\nn = n + 1\nuntil true\nprint("once", n)', 'at least once', 'once\t1');
});

test('repeat accumulates across iterations', () => {
  assertRuns('local s = 0\nlocal i = 5\nrepeat\ns = s + i\ni = i - 1\nuntil i == 0\nprint("sum", s)', 'accumulate', 'sum\t15');
});

test('until condition reads a body local', () => {
  // Lua's repeat scoping: the condition sees locals declared in the body.
  assertRuns('local pass = 0\nrepeat\nlocal done = pass >= 2\npass = pass + 1\nuntil done\nprint("cond", pass)', 'cond sees body local', 'cond\t3');
});

test('break exits repeat in the VM', () => {
  assertRuns('local i = 0\nrepeat\ni = i + 1\nif i == 2 then\nbreak\nend\nuntil false\nprint("brk", i)', 'break', 'brk\t2');
});

test('nested repeat runs in the VM', () => {
  assertRuns('local total = 0\nlocal i = 0\nrepeat\nlocal j = 0\nrepeat\nj = j + 1\ntotal = total + 1\nuntil j >= 2\ni = i + 1\nuntil i >= 2\nprint("nest", total)', 'nested', 'nest\t4');
});

test('repeat runs inside VM functions', () => {
  assertRuns('local function f(n)\nlocal s = 0\nlocal i = 1\nrepeat\ns = s + i\ni = i + 1\nuntil i > n\nreturn s\nend\nprint("fn", f(4))', 'fn repeat', '10');
});

test('repeat wrapping a generic for runs in the VM', () => {
  assertRuns('local t = { 10, 20 }\nlocal total = 0\nlocal round = 0\nrepeat\nfor i, v in ipairs(t) do\ntotal = total + v\nend\nround = round + 1\nuntil round >= 2\nprint("wrap", total)', 'repeat around for-in', 'wrap\t60');
});

test('repeat without until still falls back', () => {
  assert.equal(compileVmProgram('repeat\nlocal i = 1\nprint(i)'), null);
});

test('repeat trace-resistant emission keeps the single-table property', () => {
  const source = 'local i = 0\nrepeat\ni = i + 1\nuntil i >= 3\nprint("tr", i)';
  const emission = emitSeededVm(source, 'vm-repeat-tr-locals', true);
  assert.equal((emission.match(/\blocal\b/g) || []).length, 5, 'trace-resistant VM must keep exactly five locals (the v3.13.31 morph circuit adds one)');
});

test('repeat runs in trace-resistant builds', () => {
  const source = 'local i = 0\nrepeat\ni = i + 1\nuntil i >= 3\nprint("tr", i)';
  assert.notEqual(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, traceResistant: true, seed: 'vm-repeat-tr' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes('tr\t3'), result.stdout);
});

test('repeat VM emission is deterministic under seed', () => {
  const source = 'local i = 0\nrepeat\ni = i + 1\nuntil i >= 3\nprint(i)';
  assert.equal(emitSeededVm(source, 'vm-repeat-det'), emitSeededVm(source, 'vm-repeat-det'));
});
