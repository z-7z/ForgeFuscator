const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
function run(source, name) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seeded-test-'));
  try {
    const file = path.join(directory, (name || 'main') + '.luau');
    fs.writeFileSync(file, source);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
// v3.13.13.2 regression: seeded builds are deterministic and never retry,
// so a generated name colliding with a LuaU keyword was a hard build
// failure (Unexpected identifier at the site). Sweep seeds x option matrix.
test('seeded builds never emit LuaU keywords as symbol names (v3.13.13.2)', () => {
  const source = 'local a=6 local b=7 print(a*b)';
  const variants = [
    { antiDumper: true },
    { protection: 'max' },
    { antiDumper: true, traceResistant: true, compress: true, decoys: true },
  ];
  for (let seed = 1; seed <= 12; seed++) {
    for (const extra of variants) {
      const options = Object.assign({ seed: String(seed) }, extra);
      const result = run(obfuscate(source, options), 'seeded');
      assert.equal(result.status, 0, JSON.stringify(options) + ': ' + result.stderr);
      assert.equal(result.stdout, '42\n', JSON.stringify(options));
    }
  }
});
test('seeded big-source antiDumper builds run intact (v3.13.13.2)', () => {
  const lines = [];
  for (let i = 0; i < 260; i++) lines.push('local v' + i + '=' + (i * 7 + 1) + ' local w' + i + '=v' + i + '*' + (i % 9 + 2));
  lines.push('print(w100 + w150 + w200)');
  const big = lines.join('' + String.fromCharCode(10));
  const expect = (100 * 7 + 1) * (100 % 9 + 2) + (150 * 7 + 1) * (150 % 9 + 2) + (200 * 7 + 1) * (200 % 9 + 2);
  for (let seed = 1; seed <= 4; seed++) {
    for (const extra of [{ antiDumper: true, lazyRegions: true }, { protection: 'max' }]) {
      const options = Object.assign({ seed: String(seed) }, extra);
      const result = run(obfuscate(big, options), 'seeded-big');
      assert.equal(result.status, 0, JSON.stringify(options) + ': ' + result.stderr);
      assert.equal(result.stdout, String(expect) + '\n', JSON.stringify(options));
    }
  }
});
