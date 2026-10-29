const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSymbols } = require('../server/core/symbols');
const { luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');
test('chained XOR and randomized radix-64 preserve every byte including zero', () => {
  const symbols = createSymbols();
  assert.equal(new Set(symbols.alphabet).size, 64);
  const bytes = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbol-test-'));
  try {
    const input = path.join(dir, 'test.luau');
    fs.writeFileSync(input, symbols.decoder + '\nassert(' + symbols.encode(bytes) + '==' + luaStr(bytes) + ')\nassert(' + symbols.encode(Buffer.alloc(0)) + '=="")');
    const result = spawnSync(tool('luau'), [input], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('symbol alphabets and masks vary per output', () => {
  const a = createSymbols();
  const b = createSymbols();
  assert.notEqual(a.alphabet, b.alphabet);
  assert.notEqual(a.encode(Buffer.alloc(100, 42)), b.encode(Buffer.alloc(100, 42)));
});
test('radix-64 tail lengths round-trip without padding or escaped punctuation', () => {
  const symbols = createSymbols();
  const assertions = [];
  for (let length = 0; length <= 260; length++) {
    const bytes = Buffer.from(Array.from({length}, (_, i) => (i * 73 + length) & 255));
    const encoded = symbols.encode(bytes);
    assert.match(encoded, /^unmask\("[A-Za-z0-9_-]*",\d+\)$/);
    const text = /^unmask\("([A-Za-z0-9_-]*)"/.exec(encoded)[1];
    assert.equal(text.length, Math.ceil(length * 8 / 6));
    assertions.push('assert(' + encoded + '==' + luaStr(bytes) + ')');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radix-tails-'));
  try {
    const file = path.join(dir, 'test.luau');
    fs.writeFileSync(file, symbols.decoder + '\n' + assertions.join('\n'));
    const result = spawnSync(tool('luau'), [file], {encoding:'utf8',timeout:20000});
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
