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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-compound-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-compound' });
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

// v3.13.36: compound assignment (+=, -=, *=, /=, %=, ..=) enters the Random
// VM as pure desugaring on the existing opcode set — no new opcodes, no
// dispatch or register-file changes.
test('plain variable compound add runs in the VM', () => {
  assertRuns('local x = 10\nx += 5\nprint("add", x)', 'add', 'add\t15');
});

test('compound subtract and multiply run in the VM', () => {
  assertRuns('local x = 10\nx -= 4\nx *= 2\nprint("sm", x)', 'sub/mul', 'sm\t12');
});

test('compound mod and concat run in the VM', () => {
  assertRuns('local x = 13\nx %= 5\nlocal s = "a"\ns ..= "b"\nprint("mc", x, s)', 'mod/concat', 'mc\t3\tab');
});

test('compound divide runs in the VM', () => {
  assertRuns('local x = 20\nx /= 4\nprint("div", x == 5)', 'divide', 'div\ttrue');
});

test('dotted property compound assign runs in the VM', () => {
  assertRuns('local t = {}\nt.n = 4\nt.n += 6\nprint("dot", t.n)', 'dotted', 'dot\t10');
});

test('indexed compound assign runs in the VM', () => {
  assertRuns('local m = {}\nm[2] = 7\nm[2] *= 3\nprint("idx", m[2])', 'indexed', 'idx\t21');
});

test('nested chain compound assign runs in the VM', () => {
  assertRuns('local a = { b = { c = 2 } }\na.b.c += 8\nprint("nest", a.b.c)', 'nested chain', 'nest\t10');
});

test('expression key compound assign runs in the VM', () => {
  assertRuns('local k = "x"\nlocal t = {}\nt[k] = "y"\nt[k] ..= "z"\nprint("exp", t[k])', 'expr key', 'exp\tyz');
});

test('global compound assign runs in the VM', () => {
  assertRuns('g = 4\ng += 6\nprint("gl", g)', 'global', 'gl\t10');
});

test('compound assign inside VM functions', () => {
  assertRuns('local function f(n)\nn += 2\nreturn n\nend\nprint("fn", f(5))', 'function body', 'fn\t7');
});

test('compound assign accumulates inside a VM loop', () => {
  assertRuns('local s = 0\nfor i = 1, 4 do\ns += i\nend\nprint("loop", s)', 'loop', 'loop\t10');
});

test('unsupported compound operators still fall back', () => {
  assert.equal(compileVmProgram('local x = 1\nx ^= 2'), null);
});

test('compound assign runs in trace-resistant builds', () => {
  const source = 'local x = 1\nx += 2\nprint("tr", x)';
  assert.notEqual(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, traceResistant: true, seed: 'vm-compound-tr' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes('tr\t3'), result.stdout);
});

test('compound trace-resistant emission keeps the single-table property', () => {
  const source = 'local x = 1\nx += 2\nprint("tr", x)';
  const emission = emitSeededVm(source, 'vm-compound-tr-locals', true);
  assert.equal((emission.match(/\blocal\b/g) || []).length, 5, 'trace-resistant VM must keep exactly five locals (the v3.13.31 morph circuit adds one)');
});

test('compound VM emission is deterministic under seed', () => {
  const source = 'local x = 1\nx += 2\nprint(x)';
  assert.equal(emitSeededVm(source, 'vm-compound-det'), emitSeededVm(source, 'vm-compound-det'));
});
