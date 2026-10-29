const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSymbols } = require('../server/core/symbols');
const { luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'symbols-test-'));
  try {
    const file = path.join(dir, 'test.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function soupLength(byteLength) {
  return 5 * Math.floor(byteLength / 4) + (byteLength % 4 ? byteLength % 4 + 1 : 0);
}

function extractText(expression) {
  const m = /"([^"]*)"/.exec(expression);
  assert.ok(m, 'expression contains a quoted literal: ' + expression);
  return m[1];
}

test('chained-state soup preserves every byte including zero', () => {
  const symbols = createSymbols();
  const bytes = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256));
  const calls = [
    symbols.encode(bytes),
    symbols.encode(Buffer.alloc(0)),
    symbols.encode(bytes),
  ];
  const code = symbols.decoder + '\n'
    + `assert(${calls[0]}==${luaStr(bytes)})\n`
    + `assert(${calls[1]}=="")\n`
    + `assert(${calls[2]}==${luaStr(bytes)})\n`;
  const result = runLuau(code);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('output is punctuation-mixed soup with no backtick, quote or backslash', () => {
  const symbols = createSymbols();
  for (const length of [1, 2, 3, 5, 31, 100, 257]) {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => (i * 61 + length) & 255));
    const text = extractText(symbols.encode(bytes));
    assert.equal(text.length, soupLength(length));
    // ASCII 33..126 minus '"' (34), '\' (92) and '`' (96)
    assert.doesNotMatch(text, /["\\`]/);
    assert.doesNotMatch(text, /[\x00-\x20]/);
  }
});

test('symbol alphabets, names and encodings vary per output', () => {
  const a = createSymbols();
  const b = createSymbols();
  for (const alph of a.alphabets) {
    assert.equal(new Set(alph).size, 91);
    assert.doesNotMatch(alph, /["\\`]/);
  }
  assert.equal(a.alphabets.length, 4);
  assert.notEqual(a.alphabets.join(''), b.alphabets.join(''));
  assert.notEqual(a.encode(Buffer.alloc(100, 42)), b.encode(Buffer.alloc(100, 42)));
  assert.notEqual(a.name, b.name);
});

test('soup tails round-trip in emission order', () => {
  const symbols = createSymbols();
  const assertions = [];
  for (let length = 0; length <= 260; length++) {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => (i * 73 + length) & 255));
    assertions.push(`assert(${symbols.encode(bytes)}==${luaStr(bytes)})`);
  }
  const result = runLuau(symbols.decoder + '\n' + assertions.join('\n'));
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('decoding is order-dependent (shuffled order must fail)', () => {
  const symbols = createSymbols();
  const A = Buffer.from(Array.from({ length: 77 }, (_, i) => (i * 7 + 3) & 255));
  const B = Buffer.from(Array.from({ length: 33 }, (_, i) => (250 - i * 2) & 255));
  const ea = symbols.encode(A);
  const eb = symbols.encode(B);
  const good = runLuau(symbols.decoder + `\nassert(${ea}==${luaStr(A)})\nassert(${eb}==${luaStr(B)})`);
  assert.equal(good.status, 0, good.stderr);
  const bad = runLuau(symbols.decoder + `\nassert(${eb}==${luaStr(B)})\nassert(${ea}==${luaStr(A)})`);
  assert.notEqual(bad.status, 0, 'swapped order unexpectedly succeeded');
});

test('decoys are valid chain participants placed before real calls', () => {
  const symbols = createSymbols();
  const noise = symbols.decoy(20);
  const bytes = Buffer.from(Array.from({ length: 40 }, (_, i) => (i * 11) & 255));
  const real = symbols.encode(bytes);
  const result = runLuau(symbols.decoder + `\nlocal _=${noise}\nassert(${real}==${luaStr(bytes)})`);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
