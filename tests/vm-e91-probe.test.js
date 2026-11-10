const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-e91-probe-'));
  try {
    const file = path.join(dir, 'a.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const N = 25;
const variants = {
  vm_tr_compress: { antiDumper: true, randomVM: true, traceResistant: true, compress: true },
  vm_tr: { antiDumper: true, randomVM: true, traceResistant: true },
  vm_compress: { antiDumper: true, randomVM: true, compress: true },
  max: { protection: 'max' },
  vm_plain: { randomVM: true },
};
const sources = [
  'local a=6 local b=7 print(a*b)',
  'local s=0 for i=1,10 do s=s+i end print(s)',
];
for (const [name, opts] of Object.entries(variants)) {
  test('E91 probe ' + name + ' x' + N, () => {
    const failures = [];
    for (let i = 0; i < N; i++) {
      const src = sources[i % sources.length];
      try {
        const code = obfuscate(src, opts);
        const result = run(code);
        if (result.status !== 0) failures.push('#' + i + ' [' + src.slice(0, 12) + ']: ' + String(result.stderr || result.stdout || '').slice(0, 200));
      } catch (err) { failures.push('#' + i + ' BUILD: ' + String(err && err.message).slice(0, 200)); }
    }
    assert.equal(failures.length, 0, failures.slice(0, 5).join(' | '));
  });
}