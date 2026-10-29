const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { encrypt, luaStr } = require('../server/core/serializer');
const { tool } = require('../server/core/tools');
const decoder = fs.readFileSync(path.join(__dirname, '../runtime/aead.luau'), 'utf8');
function run(envelope, expected, fails = false) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aead-test-'));
  try {
    const file = path.join(temp, 'check.luau');
    const { ciphertext, key, nonce, tag } = envelope;
    const call = `decoder(${[ciphertext, key, nonce, tag].map(luaStr).join(',')})`;
    fs.writeFileSync(file, `local decoder=(function() ${decoder} end)();${fails ? `local ok=pcall(function() ${call} end);assert(not ok)` : `assert(${call}==${luaStr(expected)})`}`);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
for (const length of [0, 1, 15, 16, 17, 63, 64, 65, 1024, 8192]) {
  test('AEAD decoder agrees with Node crypto for ' + length + ' bytes', () => {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => i % 256));
    run(encrypt(bytes), bytes);
  });
}
for (const field of ['ciphertext', 'key', 'nonce', 'tag']) {
  test('AEAD rejects altered ' + field, () => {
    const envelope = encrypt(Buffer.from('return 42'));
    envelope[field][0] ^= 1;
    run(envelope, null, true);
  });
}
test('AEAD rejects malformed nonce', () => {
  const envelope = encrypt(Buffer.from('return 42'));
  envelope.nonce = envelope.nonce.subarray(1);
  run(envelope, null, true);
});
test('fixed vector matches independent Python cryptography implementation', () => {
  const bytes = Buffer.from('LuaU authenticated payload');
  const key = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
  const nonce = Buffer.from(Array.from({ length: 12 }, (_, i) => i));
  const expected = Buffer.from('c58e69550976d034dfe65187f17e6f17ac149297300dc1d687f31638a1338e70debc0c12fc9ff55987a8', 'hex');
  const envelope = encrypt(bytes, key, nonce);
  assert.deepEqual(Buffer.concat([envelope.ciphertext, envelope.tag]), expected);
  run({ key, nonce, ciphertext: expected.subarray(0, -16), tag: expected.subarray(-16) }, bytes);
});
