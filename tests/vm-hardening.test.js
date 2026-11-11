const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const rng = require('../server/core/rng');
const { root, tool } = require('../server/core/tools');

const NL = String.fromCharCode(10);

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-hard-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function kdfConstants() {
  const raw = fs.readFileSync(path.join(root, 'runtime/kdf.luau'), 'utf8');
  return [...raw.matchAll(/local [kh]=\{([\d,]+)\}/g)].flatMap((m) => m[1].split(','));
}

// v3.13.26 note: full-artifact equality is NOT asserted anywhere - the seed
// replays the obfuscation structure only; key material, nonces and salts
// always stay CSPRNG.
test('v3.13.26: SHA-256 tables never ship as visible constants', () => {
  const constants = kdfConstants();
  assert.equal(constants.length, 72);
  const combos = [
    {},
    { antiDumper: true, traceResistant: true },
    { robloxMode: true },
    { hideVM: true, traceResistant: true },
  ];
  for (const options of combos) {
    const code = obfuscate('local n=2+3 print(n)', options);
    for (const c of constants) assert.ok(!code.includes(c), 'constant leaked: ' + c + ' in ' + JSON.stringify(options));
    const result = runLuau(code);
    assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 300));
    assert.equal(result.stdout, '5' + NL);
  }
});

test('v3.13.26: masked kdf seeded builds run clean and hide constants', () => {
  const constants = kdfConstants();
  const code = obfuscate('local n=2+3 print(n)', { seed: 'kdf-replay' });
  for (const c of constants) assert.ok(!code.includes(c), 'constant leaked: ' + c);
  const result = runLuau(code);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 300));
  assert.equal(result.stdout, '5' + NL);
});

const VM_SRC = 'local s=0 for i=1,4 do s=s+i end local t={tag=7} function t:show(x) print(self.tag+x) end t:show(3) while s>0 do s=s-2 end print(s)';
const VM_EXPECT = '10' + NL + '0' + NL;

test('v3.13.26: randomVM dispatch tree runs, plain and trace-resistant', () => {
  for (const tr of [false, true]) {
    rng.setBuildSeed('dispatch-tree');
    const program = compileVmProgram(VM_SRC);
    assert.notEqual(program, null, 'program must enter the VM');
    const profile = buildProfile(rng);
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals, program.functions);
    rng.clearBuildSeed();
    assert.ok(!source.includes(NL));
    assert.ok(source.includes('while true do'));
    assert.ok(!source.includes(' elseif '), 'the flat elseif dispatch chain must be gone');
    const result = runLuau(source);
    assert.equal(result.status, 0, ((result.stderr || '') + ' | ' + (result.stdout || '')).slice(0, 300));
    assert.equal(result.stdout, VM_EXPECT);
  }
});

test('v3.13.26: dispatch tree emission is seed-reproducible and diverges across seeds', () => {
  const build = (seed) => {
    rng.setBuildSeed(seed);
    const program = compileVmProgram(VM_SRC);
    const profile = buildProfile(rng);
    const emitted = emitVmSource(serializeProgram(program, profile), profile, program.varCount, true, program.globals, program.functions);
    rng.clearBuildSeed();
    return emitted;
  };
  const a = build('tree-a');
  assert.equal(a, build('tree-a'), 'same seed must replay the dispatch tree');
  assert.notEqual(a, build('tree-b'), 'different seeds must emit different trees');
  const result = runLuau(a);
  assert.equal(result.status, 0, ((result.stderr || '') + ' | ' + (result.stdout || '')).slice(0, 300));
  assert.equal(result.stdout, VM_EXPECT);
});

test('v3.13.26: randomVM end-to-end through obfuscate stays green', () => {
  const code = obfuscate(VM_SRC, { randomVM: true, traceResistant: true, seed: 'e2e-tree' });
  const result = runLuau(code);
  assert.equal(result.status, 0, ((result.stderr || '') + ' | ' + (result.stdout || '')).slice(0, 300));
  assert.equal(result.stdout, VM_EXPECT);
});
