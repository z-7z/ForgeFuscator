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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-index-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-idx' });
  const result = run(code);
  assert.equal(result.status, 0, label + '\n' + (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes(needle), label + ' output: ' + result.stdout);
}

// Seeded builds replay the obfuscation structure only; buildID, watermark,
// chunk salts and AEAD material stay CSPRNG by design, so full artifacts are
// never byte-identical. The replay guarantee is asserted at the VM emitter
// layer, where the seed fully determines the output.
function emitSeededVm(source, seed) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, 'source must be inside the VM subset');
  buildRng.setBuildSeed(seed);
  try {
    const profile = buildProfile(buildRng);
    const bytes = serializeProgram(program, profile);
    return emitVmSource(bytes, profile, program.varCount, false, program.globals, program.functions);
  } finally { buildRng.clearBuildSeed(); }
}

// v3.13.21: index reads t[k], index assignments t[k] = v (including mixed
// dot/index chains) and multi-argument print all enter the Random VM.
test('index reads run in the VM', () => {
  assertRuns('local t = { "a", "b", "c" }\nprint("read", t[2])', 'index read', 'b');
});

test('computed index reads run in the VM', () => {
  assertRuns('local t = { [10] = "ten", hp = 100 }\nlocal i = 5 + 5\nprint("comp", t[i], t["h" .. "p"])', 'computed read', 'ten');
});

test('index assignments run in the VM', () => {
  assertRuns('local t = { "a", "b" }\nt[1] = "x"\nlocal k = 2\nt[k] = "y"\nprint("assign", t[1], t[2])', 'index assign', 'x');
});

test('mixed dot/index chains run in the VM', () => {
  assertRuns('local cfg = { list = { 1, 2 }, data = { count = 0 } }\ncfg.data.count = 7\ncfg.list[2] = 99\nprint("mix", cfg.data.count, cfg.list[2])', 'mixed chains', '99');
});

test('nested index chains run in the VM', () => {
  assertRuns('local m = { { { tag = "deep" } } }\nprint("nested", m[1][1].tag)\nm[1][1].tag = "set"\nprint("nested2", m[1][1].tag)', 'nested', 'set');
});

test('multi-argument print runs in the VM', () => {
  assertRuns('local a = 1\nlocal b = "two"\nprint("values", a, b, a + 2)', 'multi print', 'values');
});

test('index VM emission is deterministic under seed', () => {
  const source = 'local t = { 1, 2 } t[1] = t[2] + 5 print(t[1])';
  assert.equal(emitSeededVm(source, 'vm-idx-det'), emitSeededVm(source, 'vm-idx-det'));
});

test('generic for runs inside the VM (v3.13.22)', () => {
  const source = 'local t = { "x" }\nfor k, v in pairs(t) do\nprint("fb", v)\nend';
  assert.notEqual(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, seed: 'vm-idx-fb' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 500));
  assert.ok((result.stdout || '').includes('fb'), result.stdout);
});
