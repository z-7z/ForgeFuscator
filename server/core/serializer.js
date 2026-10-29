const { randomBytes, createCipheriv } = require('node:crypto');
function luaStr(bytes) {
  return '"' + Array.from(Buffer.from(bytes), byte => '\\' + String(byte).padStart(3, '0')).join('') + '"';
}
function encrypt(bytes, key = randomBytes(32), nonce = randomBytes(12)) {
  const cipher = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  cipher.setAAD(Buffer.from('LUAU-VM:3'));
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext, key, nonce, tag: cipher.getAuthTag() };
}
function serializeAll(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new Error('Expected Luau bytecode.');
  const result = encrypt(bytes);
  return Object.fromEntries(Object.entries(result).map(([name, value]) => [name, luaStr(value)]));
}
module.exports = { luaStr, encrypt, serializeAll };
