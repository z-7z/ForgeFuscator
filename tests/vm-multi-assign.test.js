const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
const NL = String.fromCharCode(10);
function run(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-multi-assign-'));
  try {
    const file = path.join(dir, 'main.luau');
    fs.writeFileSync(file, source);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const cases = [
  ['local a,b=2,3 print(a+b)', '5'],
  ['local a,b,c=1,2 print(a+b)', '3'],
  ['local a,b,c=1,2 print(c)', 'nil'],
  ['local a=1 local b=2 a,b=b,a print(a,b)', '2\t1'],
  ['local x print(x)', 'nil'],
  ['local a,b,c=7 print(a,b,c)', '7\tnil\tnil'],
  ['g1,g2=7,8 print(g1+g2)', '15'],
  ['local t={5,6} local a,b=t[1],t[2] print(a*b)', '30'],
];
test('v3.13.37: multiple assignment and bare locals run in the VM', () => {
  for (const [source, expected] of cases) {
    const r = run(obfuscate(source, { randomVM: true, seed: 'ma-1' }));
    assert.equal(r.status, 0, source + ': ' + (r.stderr || '').slice(0, 300));
    assert.equal(r.stdout, expected + NL, source);
  }
});
test('v3.13.37: swap semantics match Lua through temp registers', () => {
  const r = run(obfuscate('local a=1 local b=2 a,b=b,a print(a,b)', { randomVM: true, traceResistant: true, seed: 'ma-tr' }));
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.equal(r.stdout, '2\t1' + NL);
});
test('v3.13.37: more expressions than names falls back and still runs', () => {
  const r = run(obfuscate('local a,b=1,2,3 print(a+b)', { seed: 'ma-fb' }));
  assert.equal(r.status, 0, (r.stderr || '').slice(0, 300));
  assert.equal(r.stdout, '3' + NL);
});
