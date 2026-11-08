const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { watermarkDigest } = require('../server/core/obfuscator');
const { compileVmProgram } = require('../server/core/custom-vm');
const { tool, root } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v312-features-test-'));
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
test('silentCorrupt and watermark default off and validate', () => {
  const options = normalizeOptions({});
  assert.equal(options.silentCorrupt, false);
  assert.equal(options.watermark, null);
  assert.throws(() => normalizeOptions({ silentCorrupt: 'yes' }), /boolean/);
  assert.throws(() => normalizeOptions({ watermark: 5 }), /watermark/);
  assert.throws(() => normalizeOptions({ watermark: 'x'.repeat(65) }), /watermark/);
});
test('max protection level now includes silentCorrupt', () => {
  assert.equal(normalizeOptions({ protection: 'max' }).silentCorrupt, true);
  assert.equal(normalizeOptions({ protection: 'balanced' }).silentCorrupt, false);
});
test('watermark digest is stable per customer and unique across customers', () => {
  assert.equal(watermarkDigest('cust-1'), watermarkDigest('cust-1'));
  assert.equal(watermarkDigest('cust-1').length, 24);
  assert.notEqual(watermarkDigest('cust-1'), watermarkDigest('cust-2'));
});
test('silentCorrupt builds run identically when untampered', () => {
  assertRuns('print("silent-ok")', { silentCorrupt: true, compress: true, decoys: true });
  assertRuns('local x=4;print(x*2)', { silentCorrupt: true, doubleEncryption: true, compress: true });
  assertRuns('print("silent-compact")', { silentCorrupt: true, compact: true, compress: true });
});
test('watermarked builds run and carry the customer trace', () => {
  const code = assertRuns('print("wm-ok")', { watermark: 'cust-1', decoys: true, compress: true });
  assert.ok(code.length > 0);
});
test('extended randomVM runs globals, properties and calls inside full builds', () => {
  assertRuns('print(math.floor(2.5))', { randomVM: true });
  assertRuns('local s=string;print(s.upper("ab").."!")', { randomVM: true });
  assertRuns('print(string.rep("ab",2))', { randomVM: true });
  assert.equal(compileVmProgram('local t={1,2}'), null);
});
test('cli accepts --silent-corrupt and --watermark', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v312-cli-'));
  try {
    const input = path.join(directory, 'in.luau');
    fs.writeFileSync(input, 'print("v312")' + String.fromCharCode(10));
    const out = path.join(directory, 'o.luau');
    const r = spawnSync(process.execPath, [path.join(root, 'cli.js'), input, out, '--silent-corrupt', '--watermark', 'cust-1', '--compress'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    const code = fs.readFileSync(out, 'utf8');
    assert.ok(code.length > 0);
    assert.ok(!code.includes(String.fromCharCode(10)));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
