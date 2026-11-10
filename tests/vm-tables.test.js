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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-tables-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function assertRuns(source, label, needle) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, label + ': source must be inside the VM subset');
  const code = obfuscate(source, { randomVM: true, seed: 'vm-tbl' });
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

// v3.13.20: table constructors (named, positional, indexed, nested) and the
// length operator enter the Random VM instead of silently falling back.
test('named-key tables run in the VM', () => {
  assertRuns('local cfg = { name = "hero", hp = 100, nested = { deep = "ok" } }\nprint(cfg.name, cfg.hp, cfg.nested.deep)', 'named tables', 'hero');
});

test('positional tables and # length run in the VM', () => {
  assertRuns('local arr = { "a", "b", "c" }\nlocal n = #arr\nprint("len", n)', 'positional+#', 'len');
});

test('indexed-key tables run in the VM', () => {
  assertRuns('local t = { [1 + 1] = "two", ["k" .. "ey"] = "v" }\nprint("idx", t.key)', 'indexed tables', 'v');
});

test('table constructor mixed with functions and loops runs in the VM', () => {
  assertRuns('local acc = { total = 0, parts = { 1, 2, 3 } }\nlocal function add(t) return t.total + #t.parts end\nfor i = 1, 3 do\nacc.total = acc.total + i\nend\nprint("mix", add(acc))', 'mixed', 'mix');
});

test('table VM emission is deterministic under seed', () => {
  const source = 'local t = { a = 1, b = "x", { 1, 2 } } print(#t, t.a, t.b)';
  assert.equal(emitSeededVm(source, 'vm-tbl-det'), emitSeededVm(source, 'vm-tbl-det'));
});

test('unsupported generic for still falls back and runs', () => {
  // v3.13.22: pairs iteration now runs inside the VM, so the still-
  // unsupported shape is generalized iteration (`for i, v in t`).
  const source = 'local t = { 1, 2, 3 }\nlocal n = 0\nfor i, v in t do\nn = n + v\nend\nprint("fb", n)';
  assert.equal(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, seed: 'vm-tbl-fb' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 500));
  assert.ok((result.stdout || '').includes('fb'), result.stdout);
});
