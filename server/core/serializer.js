const { randomBytes, createCipheriv } = require('node:crypto');
function luaStr(bytes) {
  return '"' + Array.from(Buffer.from(bytes), byte => '\\' + String(byte).padStart(3, '0')).join('') + '"';
}
function encrypt(bytes, key = randomBytes(32), nonce = randomBytes(12), aad = Buffer.from('LUAU-VM:3')) {
  if (!Buffer.isBuffer(bytes) || !Buffer.isBuffer(key) || !Buffer.isBuffer(nonce) || !Buffer.isBuffer(aad)) {
    throw new TypeError('Expected Buffer encryption inputs.');
  }
  if (key.length !== 32 || nonce.length !== 12 || aad.length === 0) throw new Error('Invalid encryption parameters.');
  const cipher = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext, key, nonce, tag: cipher.getAuthTag(), aad };
}
function serializeAll(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new Error('Expected Luau bytecode.');
  const result = encrypt(bytes);
  return Object.fromEntries(Object.entries(result).map(([name, value]) => [name, luaStr(value)]));
}
module.exports = { luaStr, encrypt, serializeAll };
