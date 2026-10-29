const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { compile } = require('./compiler');
const { encrypt, luaStr } = require('./serializer');
const { keySource } = require('./key-parts');
const { root, tool } = require('./tools');
const fields = ['luau_newsettings', 'luau_validatesettings', 'luau_deserialize', 'luau_load', 'luau_getcoverage', 'vectorCtor', 'vectorSize', 'useNativeNamecall', 'namecallHandler', 'extensions', 'callHooks', 'errorHandling', 'generalizedIteration', 'allowProxyErrors', 'useImportConstants', 'reuseClosures', 'staticEnvironment', 'decodeOp', 'breakHook', 'stepHook', 'interruptHook', 'panicHook', 'mainProto', 'protoList', 'stringList', 'typesVersion', 'opcode', 'opname', 'opmode', 'kmode', 'usesAux', 'maxstacksize', 'numparams', 'nups', 'isvararg', 'linedefined', 'debugname', 'sizecode', 'debugcode', 'sizek', 'sizep', 'lineinfoenabled', 'instructionlineinfo', 'bytecodeid', 'propertyCount', 'members', 'upvalues', 'closure', 'store', 'index', 'value'];
function obscureFields(source) {
  const names = new Map(fields.map(field => [field, '_x' + randomBytes(8).toString('hex')]));
  return source.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\[(=*)\[[\s\S]*?\]\1\]|[A-Za-z_][A-Za-z0-9_]*/g, token => {
    if (names.has(token)) return names.get(token);
    if (token[0] === '"' || token[0] === "'") return token.replace(/[A-Za-z_][A-Za-z0-9_]*/g, word => names.get(word) || word);
    return token;
  });
}
function obfuscate(source, options) {
  const config = require('./options').normalizeOptions(options);
  const bytecode = compile(source);
  const envelope = encrypt(bytecode);
  const encoded = Object.fromEntries(Object.entries(envelope).filter(([name]) => name !== 'key').map(([name, value]) => [name, luaStr(value)]));
  const pieces = keySource(envelope.key, luaStr);
  const runtime = fs.readFileSync(path.join(root, 'runtime/vm.lua'), 'utf8');
  const decoder = fs.readFileSync(path.join(root, 'runtime/aead.luau'), 'utf8');
  let checksum = 0;
  for (const byte of bytecode) checksum = (checksum * 31 + byte) % 4294967296;
  const antiHook = config.antiHook ? `local references={string.byte,buffer.readu32,buffer.writeu8,bit32.bxor,bit32.lrotate,pcall,type}
if debug and debug.info then for _,fn in references do if debug.info(fn,"s")~="[C]" then error("Runtime hook detected",0) end end end
if string.byte("AZ",2)~=90 or bit32.bxor(85,170)~=255 or bit32.lrotate(1,8)~=256 then error("Runtime check failed",0) end` : '';
  const antiTamper = config.antiTamper ? `local sum=0 for i=1,#plaintext do sum=(sum*31+string.byte(plaintext,i))%4294967296 end if sum~=${checksum} then error("Integrity check failed",0) end` : '';
  const wrapper = `${pieces.declarations[0]}
${antiHook}
${pieces.declarations[1]}
local decrypt=(function() ${decoder} end)()
${pieces.declarations[2]}
local encryptedPayload=${encoded.ciphertext}
${pieces.declarations[3]}
local payloadNonce=${encoded.nonce}
${pieces.declarations[4]}
local payloadTag=${encoded.tag}
${pieces.declarations[5]}
${pieces.declarations[6]}
${pieces.assemble}
local plaintext=decrypt(encryptedPayload,reconstructedKey,payloadNonce,payloadTag)
reconstructedKey=nil
${antiTamper}
local engine=(function() ${runtime} end)()
local settings=engine.luau_newsettings()
settings.allowProxyErrors=true
settings.vectorSize=3
if Vector3 then settings.vectorCtor=Vector3.new elseif vector then settings.vectorCtor=vector.create end
local entry=engine.luau_load(plaintext,getfenv(),settings)
return entry(...)`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luau-obfuscate-'));
  try {
    const input = path.join(dir, 'wrapper.luau');
    const output = path.join(dir, 'result.luau');
    fs.writeFileSync(input, config.renameVM ? obscureFields(wrapper) : wrapper);
    const result = spawnSync(tool('darklua'), ['process', input, output, '--config', path.join(root, '.darklua.json')], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'VM transformation failed.');
    const code = fs.readFileSync(output, 'utf8').trim();
    if (/[\r\n]/.test(code)) throw new Error('Single-line output validation failed.');
    compile(code);
    return code;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = { obfuscate };
