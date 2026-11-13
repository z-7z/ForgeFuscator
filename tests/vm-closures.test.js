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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-closures-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle, seed) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: seed || 'vm-closures' });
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

// v3.13.42: closures that reference parent locals are captured instead of
// rejected. The emitted factory maps the captured name to a parent
// register-file read at CALL time (nvr[idx] / nv.fv[idx]), which is Lua's
// upvalue-by-reference semantics: reads and writes see the parent's live
// register slot. Self-recursion (v3.13.21) becomes the generic case.

test('closure reads a captured parent local', () => {
  assertRuns('local x = 41\nlocal f = function() return x end\nprint("c", f())', 'capture read', 'c\t41');
});

test('counter closure mutates the parent local by reference', () => {
  assertRuns('local function mk()\nlocal n = 0\nreturn function()\nn = n + 1\nreturn n\nend\nend\nlocal a = mk()\nlocal b = mk()\na()\na()\nb()\nprint("k", a(), b())', 'counter', 'k\t3\t2');
});

test('closure passed as a callback argument', () => {
  assertRuns('local function apply(f, v)\nreturn f(v)\nend\nlocal base = 10\nprint("a", apply(function(x) return base + x end, 5))', 'callback', 'a\t15');
});

test('nested depth-2 closures capture the outer local', () => {
  assertRuns('local function outer()\nlocal tag = "deep"\nreturn function()\nreturn function()\nreturn tag\nend\nend\nend\nprint("n", outer()()())', 'nested', 'n\tdeep');
});

test('closure captured inside a loop body', () => {
  assertRuns('local fs = {}\nfor i = 1, 3 do\nfs[i] = function() return i end\nend\nprint("l", fs[1]() .. "," .. fs[2]() .. "," .. fs[3]())', 'loop capture', 'l\t1,2,3');
});

test('self-recursion still works after the capture generalization', () => {
  assertRuns('local function fib(n)\nif n < 2 then return n end\nreturn fib(n - 1) + fib(n - 2)\nend\nprint("r", fib(10))', 'recursion', 'r\t55');
});

test('capturing closure runs in trace-resistant emission', () => {
  const source = 'local x = 6\nlocal f = function() return x * 7 end\nprint("t", f())';
  const emission = emitSeededVm(source, 'vm-closures-tr-run', true);
  assert.ok(!emission.includes(String.fromCharCode(10)), 'single-line emission');
  const result = run(emission);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes('t\t42'), 'output: ' + result.stdout);
});

test('trace-resistant locals count unchanged with a capturing closure', () => {
  const source = 'local x = 1\nlocal f = function() return x end\nprint("q", f())';
  const emission = emitSeededVm(source, 'vm-closures-tr-locals', true);
  assert.equal((emission.match(/\blocal\b/g) || []).length, 11, 'trace-resistant VM must keep the interpreter state inside tables');
});

test('closure emission is deterministic under seed', () => {
  const source = 'local x = 2\nlocal f = function() return x + 1 end\nprint("z", f())';
  assert.equal(emitSeededVm(source, 'vm-closures-det'), emitSeededVm(source, 'vm-closures-det'));
});

test('full pipeline with randomVM runs a capturing closure', () => {
  const source = 'local acc = 0\nlocal function add(v)\nacc = acc + v\nend\nadd(3)\nadd(4)\nprint("p", acc)';
  assertRuns(source, 'full pipeline', 'p\t7', 'vm-closures-full');
});
