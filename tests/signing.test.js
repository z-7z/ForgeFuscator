const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { signArtifact, verifyArtifact, keyId } = require('../server/core/signing');

test('Ed25519 signatures verify only the original artifact', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const code = 'print("signed")';
  const signature = signArtifact(code, privatePem);
  assert.equal(signature.algorithm, 'Ed25519');
  assert.equal(signature.keyId, keyId(publicPem));
  assert.equal(verifyArtifact(code, signature, publicPem), true);
  assert.equal(verifyArtifact(code + ' ', signature, publicPem), false);
});

test('signing is optional when no private key is configured', () => {
  assert.equal(signArtifact('print(1)', ''), null);
});
