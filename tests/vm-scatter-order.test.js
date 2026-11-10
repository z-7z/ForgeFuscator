const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-scatter-order-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// v3.13.21 regression: the scattered-bytecode reassembly used to follow
// the SHUFFLED table order instead of the original piece order, so most
// randomVM builds died with E91: invalid VM instruction. The for-loop
// source produces enough bytecode to force 2-4 pieces plus decoys; with
// the old code ~5 out of 6 of these seeds fail, so every seed must now
// build, run and print the correct result.
test('scattered bytecode reassembles in original piece order (E91 regression)', () => {
  const source = 'local s=0 for i=1,25 do s=s+i end print(s)';
  for (let k = 0; k < 12; k++) {
    const seed = 'scat-' + k;
    const code = obfuscate(source, { randomVM: true, traceResistant: k % 2 === 1, compress: k % 3 === 0, seed });
    const result = run(code);
    assert.equal(result.status, 0, 'seed ' + seed + ': ' + ((result.stderr || '') + (result.stdout || '')).slice(0, 300));
    assert.ok((result.stdout || '').includes('325'), 'seed ' + seed + ' output: ' + result.stdout);
  }
});
