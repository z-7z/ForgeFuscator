const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { splitKey, keySource } = require('../server/core/key-parts');
const { luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');

function join(parts) {
  const key = Buffer.alloc(32);
  for (const part of parts) for (let j = 0; j < part.bytes.length; j++) key[part.offset + j] = part.bytes[j] ^ part.mask[j];
  return key;
}

test('key is split into exactly eight nonempty pieces covering all 32 bytes', () => {
  const key = randomBytes(32);
  const parts = splitKey(key);
  assert.equal(parts.length, 8);
  assert.deepEqual(parts.map(part => part.bytes.length).sort(), [4, 4, 4, 4, 4, 4, 4, 4]);
  assert.deepEqual(parts.flatMap(part => Array.from(part.bytes, (_, i) => part.offset + i)).sort((a, b) => a - b), Array.from({ length: 32 }, (_, i) => i));
  assert.deepEqual(join(parts), key);
});

test('each output receives fresh masks and shuffled pieces', () => {
  const key = Buffer.alloc(32, 42);
  const samples = Array.from({ length: 12 }, () => splitKey(key));
  assert.ok(new Set(samples.map(parts => parts.map(part => part.offset).join(','))).size > 1);
  assert.notDeepEqual(samples[0], samples[1]);
  for (const parts of samples) assert.deepEqual(join(parts), key);
});

test('generated Luau reconstructs the key before authenticated decryption', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'key-parts-'));
  try {
    const key = randomBytes(32);
    const generated = keySource(key, luaStr);
    assert.equal(generated.declarations.length, 16);
    const file = path.join(folder, 'key.luau');
    fs.writeFileSync(file, generated.declarations.join('\n') + '\n' + generated.assemble + '\nassert(reconstructedKey==' + luaStr(key) + ')\n');
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test('invalid key lengths are rejected', () => {
  for (const key of [Buffer.alloc(31), Buffer.alloc(33), 'key', null]) assert.throws(() => splitKey(key), /32-byte/);
});
