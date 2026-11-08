const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { generateKeyCircuit } = require('../server/core/key-circuit');
const rng = require('../server/core/rng');
const { tool, root } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v38-features-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
function assertRuns(source, options) {
  const expected = run(source).stdout;
  const code = obfuscate(source, options);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
  return code;
}
test('randomVM and doubleEncryption default off and validate as booleans', () => {
  const options = normalizeOptions({});
  assert.equal(options.randomVM, false);
  assert.equal(options.doubleEncryption, false);
  assert.throws(() => normalizeOptions({ randomVM: 'yes' }), /boolean/);
  assert.throws(() => normalizeOptions({ doubleEncryption: 1 }), /boolean/);
});
test('randomVM build runs and prints identical output', () => {
  assertRuns('local x=3;print(x*2+1)', { randomVM: true });
});
test('randomVM covers strings, concat, precedence and division', () => {
  assertRuns('local a="foo";local b="bar";print((a..b).."!")', { randomVM: true });
  assertRuns('local x=2+3*4;print(x);print(10/4)', { randomVM: true });
});
test('randomVM falls back for sources outside the VM subset', () => {
  assertRuns('print(math.floor(2.5))', { randomVM: true });
  assertRuns('local t={1,2};print(t[1]+t[2])', { randomVM: true });
});
test('randomVM builds diverge without a seed', () => {
  rng.clearBuildSeed();
  const a = obfuscate('print(1+2)', { randomVM: true });
  const b = obfuscate('print(1+2)', { randomVM: true });
  assert.notEqual(a, b);
});
test('doubleEncryption builds run and match original output', () => {
  assertRuns('print("double-ok")', { doubleEncryption: true, compress: true, decoys: true });
});
test('doubleEncryption works compact and without the anti-tamper header', () => {
  assertRuns('print("double-compact")', { doubleEncryption: true, compact: true, compress: true, antiTamper: false });
});
test('doubleEncryption combined with randomVM', () => {
  assertRuns('local x=5;print(x*3)', { doubleEncryption: true, randomVM: true, compress: true, decoys: true });
});
test('key circuit is stronger: 64-128 ops per build', () => {
  const counts = new Set();
  for (let i = 0; i < 30; i++) {
    const circuit = generateKeyCircuit();
    assert.ok(circuit.ops.length >= 64 && circuit.ops.length <= 128);
    counts.add(circuit.ops.length);
  }
  assert.ok(counts.size > 1);
});
test('cli accepts --random-vm and --double-encrypt', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v38-cli-'));
  try {
    const input = path.join(directory, 'in.luau');
    fs.writeFileSync(input, 'print("v38")' + String.fromCharCode(10));
    const out = path.join(directory, 'o.luau');
    const r = spawnSync(process.execPath, [path.join(root, 'cli.js'), input, out, '--random-vm', '--double-encrypt', '--compress'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const code = fs.readFileSync(out, 'utf8');
    assert.ok(code.length > 0);
    assert.ok(!code.includes(String.fromCharCode(10)));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
test('doubleEncryption adds bounded overhead instead of doubling the artifact', () => {
  const source = 'print("double-size")';
  const plain = obfuscate(source, { seed: 'double-size', compress: true });
  const doubled = obfuscate(source, { seed: 'double-size', compress: true, doubleEncryption: true });
  assert.ok(doubled.length < plain.length * 1.2, 'double artifact should stay within 20% of the single-layer build (got ' + doubled.length + ' vs ' + plain.length + ')');
});
test('doubleEncryption with compress still runs after the v2 reorder', () => {
  const code = obfuscate('print("double-compress-v2")', { doubleEncryption: true, compress: true });
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'double-compress-v2\n');
});
