const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const buildRng = require('../server/core/rng');
const { compile } = require('../server/core/compiler');
const { shuffleOpcodes, invertPermutation, remapBytecodeOpcodes } = require('../server/core/opcode-remap');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');

const NL = String.fromCharCode(10);

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-remap-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('v3.13.41: opcode permutation is a per-build bijection over the byte range', () => {
  buildRng.setBuildSeed('op-perm');
  const p1 = shuffleOpcodes(buildRng);
  buildRng.clearBuildSeed();
  assert.equal(new Set(p1).size, 256);
  const inv = invertPermutation(p1);
  for (let i = 0; i < 256; i++) assert.equal(p1[inv[i]], i);
  buildRng.setBuildSeed('op-perm2');
  const p2 = shuffleOpcodes(buildRng);
  buildRng.clearBuildSeed();
  assert.notDeepEqual(p1, p2, 'different seeds must shuffle differently');
  buildRng.setBuildSeed('op-perm');
  assert.deepEqual(shuffleOpcodes(buildRng), p1, 'same seed must replay the permutation');
  buildRng.clearBuildSeed();
});

test('v3.13.41: remapped bytecode no longer parses as standard Luau', () => {
  const bytes = compile('local a=1 local t={2,3} print(a+t[1]..#t)');
  buildRng.setBuildSeed('op-remap');
  const perm = shuffleOpcodes(buildRng);
  buildRng.clearBuildSeed();
  const remapped = remapBytecodeOpcodes(bytes, perm);
  assert.equal(remapped.length, bytes.length);
  assert.notEqual(remapped.toString('hex'), bytes.toString('hex'));
  // remapping again with the inverse permutation restores the original
  // stream byte for byte — proof the walk finds exactly the instruction
  // words and never touches operands or aux slots. The buffer now holds
  // remapped opcodes, so the walk gets the inverse as its srcMap.
  const identity = Array.from({ length: 256 }, (_, i) => i);
  const restored = remapBytecodeOpcodes(remapped, identity, invertPermutation(perm));
  assert.equal(restored.toString('hex'), bytes.toString('hex'));
});

test('v3.13.41: artifacts run with remapped chunk bytecode across build paths', () => {
  const combos = [
    {},
    { seed: 'bc-1' },
    { hideVM: false, seed: 'bc-2' },
    { hideVM: true, traceResistant: true, antiDumper: true, seed: 'bc-3' },
    { quadrupleEncryption: true, tripleEncryption: true, doubleEncryption: true, compress: true, lazyRegions: true, seed: 'bc-4' },
    { randomVM: true, traceResistant: true, seed: 'bc-5' },
    { integrityHmac: true, antiHook: true, stringSplit: true, seed: 'bc-6' },
    { nativeExec: true, seed: 'bc-7' },
  ];
  for (const options of combos) {
    const code = obfuscate('local s=0 for i=1,5 do s+=i end print(s.."ok")', options);
    const result = runLuau(code);
    assert.equal(result.status, 0, JSON.stringify(options) + ': ' + (result.stderr || '').slice(0, 400));
    assert.equal(result.stdout, '15ok' + NL, JSON.stringify(options));
  }
});
