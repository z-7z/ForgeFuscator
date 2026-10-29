const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSymbols } = require('../server/core/symbols');
const { luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');
test('radix-64 and chained XOR preserve every byte and all tail lengths', () => {
  const symbols = createSymbols();
  assert.equal(new Set(symbols.alphabet).size, 64);
  assert.match(symbols.alphabet, /^[A-Za-z0-9_-]{64}$/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbol-test-'));
  try {
    const input = path.join(dir, 'test.luau');
    const cases = [0, 1, 2, 3, 4, 5, 255, 256, 257, 1024];
    const assertions = cases.map(length => {
      const bytes = Buffer.from(Array.from({ length }, (_, i) => i % 256));
      return 'assert(' + symbols.encode(bytes) + '==' + luaStr(bytes) + ')';
    });
    fs.writeFileSync(input, symbols.decoder + '\n' + assertions.join('\n'));
    const result = spawnSync(tool('luau'), [input], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('alphabets vary per output', () => {
  const a = createSymbols();
  const b = createSymbols();
  assert.notEqual(a.alphabet, b.alphabet);
  assert.notEqual(a.encode(Buffer.alloc(100, 42)), b.encode(Buffer.alloc(100, 42)));
});
test('payload is printable radix-64 without decimal escape expansion', () => {
  const symbols = createSymbols();
  for (const length of [0, 1, 2, 3, 100, 1024]) {
    const expression = symbols.encode(Buffer.alloc(length, 255));
    const match = /^unmask\("([A-Za-z0-9_-]*)",\d+\)$/.exec(expression);
    assert.ok(match);
    assert.equal(match[1].length, Math.ceil(length * 8 / 6));
    if (length >= 100) assert.ok(match[1].length < length * 2);
  }
});
