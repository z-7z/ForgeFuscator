const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource, OPS } = require('../server/core/custom-vm');
const buildRng = require('../server/core/rng');
const { tool } = require('../server/core/tools');

const NL = String.fromCharCode(10);

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-cov2-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function emitSeeded(source, seed, tr) {
  const program = compileVmProgram(source);
  assert.notEqual(program, null, 'source must enter the VM: ' + source);
  buildRng.setBuildSeed(seed);
  try {
    const profile = buildProfile(buildRng);
    const opRot = buildRng.randomInt(0, 254);
    const regRot = buildRng.randomInt(0, 249);
    const bytes = serializeProgram(program, profile, opRot, regRot);
    return emitVmSource(bytes, profile, program.varCount, !!tr, program.globals, program.functions, undefined, opRot, regRot);
  } finally { buildRng.clearBuildSeed(); }
}

test('v3.13.40: POW (^) joins the opcode set', () => {
  assert.ok(OPS.includes('POW'));
});

test('v3.13.40: exponent ^ runs with Lua precedence and associativity', () => {
  const cases = [
    ['local a=2^10 print(a)', '1024'],
    ['print(-2^2)', '-4'],
    ['print(2^-3)', '0.125'],
    ['print(2^3^2)', '512'],
    ['local x=3 print(x^2+1)', '10'],
    ['local t={5} print(t[1]^3)', '125'],
  ];
  for (const [source, expected] of cases) {
    for (const tr of [false, true]) {
      const emitted = emitSeeded(source, 'pow-' + tr + '-' + expected.replace('.', '_'), tr);
      const result = runLuau(emitted);
      assert.equal(result.status, 0, source + ' (tr=' + tr + '): ' + (result.stderr || '').slice(0, 300));
      assert.equal(result.stdout, expected + NL, source + ' (tr=' + tr + ')');
    }
  }
});

test('v3.13.40: hexadecimal literals run in the VM', () => {
  const cases = [
    ['local a=0x1F print(a+1)', '32'],
    ['print(0xFF)', '255'],
    ['print(0x10*0x10)', '256'],
  ];
  for (const [source, expected] of cases) {
    assert.notEqual(compileVmProgram(source), null, 'hex source must not fall back');
    for (const tr of [false, true]) {
      const emitted = emitSeeded(source, 'hex-' + tr + '-' + expected, tr);
      const result = runLuau(emitted);
      assert.equal(result.status, 0, source + ' (tr=' + tr + '): ' + (result.stderr || '').slice(0, 300));
      assert.equal(result.stdout, expected + NL, source + ' (tr=' + tr + ')');
    }
  }
});

test('v3.13.40: decimal string escapes run in the VM', () => {
  const cases = [
    ['print("\\65\\66")', 'AB'],
    ['print("\\72\\101\\108\\108\\111")', 'Hello'],
  ];
  for (const [source, expected] of cases) {
    assert.notEqual(compileVmProgram(source), null, 'escape source must not fall back');
    for (const tr of [false, true]) {
      const emitted = emitSeeded(source, 'esc-' + tr + '-' + expected, tr);
      const result = runLuau(emitted);
      assert.equal(result.status, 0, source + ' (tr=' + tr + '): ' + (result.stderr || '').slice(0, 300));
      assert.equal(result.stdout, expected + NL, source + ' (tr=' + tr + ')');
    }
  }
});

test('v3.13.40: new coverage stays deterministic under seed', () => {
  const emit = () => emitSeeded('local a=2^0x2 print(a.."\\65")', 'cov2-det', false);
  assert.equal(emit(), emit());
});

test('v3.13.40: new coverage runs end-to-end through obfuscate', () => {
  const code = obfuscate('local v=2^0x8 print(v.."\\67")', { randomVM: true, traceResistant: true, seed: 'cov2-e2e' });
  const result = runLuau(code);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 500));
  assert.equal(result.stdout, '256C' + NL);
});
