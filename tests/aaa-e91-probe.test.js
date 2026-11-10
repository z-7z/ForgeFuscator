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
const sources = ['local a=6 local b=7 print(a*b)', 'local s=0 for i=1,10 do s=s+i end print(s)'];
function sweep(label, opts, seeds) {
  const failures = [];
  for (const seed of seeds) {
    for (const src of sources) {
      try {
        const code = obfuscate(src, seed === null ? opts : Object.assign({ seed: String(seed) }, opts));
        const result = run(code);
        if (result.status !== 0) failures.push('seed=' + seed + ' src=' + src.slice(0, 8) + ' :: ' + String(result.stderr || result.stdout || '').slice(0, 160));
      } catch (err) { failures.push('seed=' + seed + ' BUILD: ' + String(err && err.message).slice(0, 160)); }
    }
  }
  return failures;
}
test('E91 probe A unseeded x15 per variant', () => {
  const all = [];
  const variants = {
    vm_tr_compress: { antiDumper: true, randomVM: true, traceResistant: true, compress: true },
    vm_tr: { antiDumper: true, randomVM: true, traceResistant: true },
    vm_compress: { antiDumper: true, randomVM: true, compress: true },
    max: { protection: 'max' },
    vm_plain: { randomVM: true },
  };
  for (const [name, opts] of Object.entries(variants)) {
    const f = sweep(name, opts, [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null]);
    if (f.length) all.push('[' + name + '] ' + f.slice(0, 3).join(' ; '));
  }
  assert.equal(all.length, 0, all.join('\n'))
});
test('E91 probe B seeded sweep 1..40', () => {
  const all = [];
  const variants = {
    vm_tr_compress: { antiDumper: true, randomVM: true, traceResistant: true, compress: true },
    vm_compress: { antiDumper: true, randomVM: true, compress: true },
    vm_tr: { antiDumper: true, randomVM: true, traceResistant: true },
    max: { protection: 'max' },
  };
  for (const [name, opts] of Object.entries(variants)) {
    const f = sweep(name, opts, Array.from({ length: 40 }, (_, i) => i + 1));
    if (f.length) all.push('[' + name + '] fails=' + f.length + ' :: ' + f.slice(0, 3).join(' ; '));
  }
  assert.equal(all.length, 0, all.join('\n'))
});