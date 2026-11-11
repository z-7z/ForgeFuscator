const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate, RIGHTS_WATERMARK } = require('../index');
const { normalizeOptions } = require('../server/core/options');
const { compressBytes, inflateBytes } = require('../server/core/compress');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'compress-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
test('compress option is validated and defaults to off', () => {
  assert.equal(normalizeOptions({}).compress, false);
  assert.equal(normalizeOptions({ compress: true }).compress, true);
  assert.throws(() => normalizeOptions({ compress: 'yes' }));
  assert.throws(() => normalizeOptions({ unknown: true }));
});
test('compressBytes round-trips through inflateBytes on patterned data', () => {
  const blocks = [
    Buffer.alloc(0),
    Buffer.from([9]),
    Buffer.from('aaaaaaaabbbbcccc', 'latin1'),
    Buffer.from('local function foo(a,b)local c=a+b return c end '.repeat(40), 'latin1'),
  ];
  const mix = [];
  for (let blk = 0; blk < 64; blk++) {
    const op = (blk * 37 + 11) % 29;
    for (let k = 0; k < 16; k++) mix.push(op);
    for (let k = 0; k < 12; k++) mix.push((blk * 53 + k * 97) & 255);
    for (let k = 0; k < 8; k++) mix.push(0, 1, 2, 3, 4, 5, 6, 7);
  }
  blocks.push(Buffer.from(mix));
  for (const block of blocks) {
    assert.ok(inflateBytes(compressBytes(block)).equals(block), 'round-trip failed for length ' + block.length);
  }
});
test('compression shrinks repetitive payload below a quarter', () => {
  const repetitive = Buffer.from('GETCATEGORYREPEAT_'.repeat(200), 'latin1');
  assert.ok(compressBytes(repetitive).length < repetitive.length / 4);
});
test('compressed build runs and prints the same output', () => {
  const src = 'local t={}for i=1,200 do t[i]="item"..i end print(#t)';
  const expected = run(src).stdout;
  const code = obfuscate(src, { compress: true });
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
});
test('compressed build is smaller than the plain build', () => {
  const src = 'local t={}for i=1,400 do t[i]="constant_string_"..i end print(#t)';
  const plain = obfuscate(src, {});
  const compressed = obfuscate(src, { compress: true });
  assert.ok(compressed.length < plain.length, 'compressed build should be smaller');
});
test('compression with robloxMode and compact still runs', () => {
  const src = 'print("compressed roblox")';
  const expected = run(src).stdout;
  const code = obfuscate(src, { compress: true, robloxMode: true, compact: true });
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
});
test('tampering with a compressed build still fails', () => {
  const src = 'print("tamper compress")';
  const code = obfuscate(src, { compress: true });
  // v3.13.33: tamper must target the sealed bootstrap, not the rights
  // watermark that now opens every artifact.
  const tampered = code.startsWith(RIGHTS_WATERMARK)
    ? RIGHTS_WATERMARK + code.slice(RIGHTS_WATERMARK.length).replace(/[a-zA-Z0-9]{12}/, 'XXXXXXXXXXXX')
    : code.replace(/[a-zA-Z0-9]{12}/, 'XXXXXXXXXXXX');
  assert.notEqual(tampered, code);
  const result = run(tampered);
  assert.notEqual(result.status, 0);
});