const { obfuscate, RIGHTS_WATERMARK } = require('./server/core/obfuscator');
const { compile } = require('./server/core/compiler');
const { signArtifact, verifyArtifact, createManifest, keyId } = require('./server/core/signing');
module.exports = { obfuscate, compile, signArtifact, verifyArtifact, createManifest, keyId, RIGHTS_WATERMARK };
