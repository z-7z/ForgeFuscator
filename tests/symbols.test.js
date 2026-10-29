const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSymbols } = require('../server/core/symbols');
const { luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');
test('chained XOR and randomized symbols preserve every byte including zero', () => {
  const symbols = createSymbols();
  assert.equal(new Set(symbols.alphabet).size, 16);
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
