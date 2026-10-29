const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { compile } = require('./compiler');
const { encrypt, luaStr } = require('./serializer');
const { keySource } = require('./key-parts');
const { createSymbols } = require('./symbols');
const { splitHybrid } = require('./hybrid');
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
function transform(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luau-obfuscate-'));
  try {
    const input = path.join(dir, 'wrapper.luau');
    const output = path.join(dir, 'result.luau');
    fs.writeFileSync(input, source);
    const result = spawnSync(tool('darklua'), ['process', input, output, '--config', path.join(root, '.darklua.json')], { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'VM transformation failed.');
    return fs.readFileSync(output, 'utf8').trim();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function obfuscate(source, options) {
  const config = require('./options').normalizeOptions(options);
  // Validate the original program, including directives, without executing it.
  if (typeof source !== 'string' || !source.trim()) throw new Error('Expected nonempty Luau source.');
  const hybrid = config.hybrid ? splitHybrid(source) : null;
  const bytecode = compile(hybrid ? hybrid.native : source);
  const symbols = createSymbols();
  const decoder = fs.readFileSync(path.join(root, 'runtime/aead.luau'), 'utf8');
  const chunks = [];
  function seal(bytes) {
    const envelope = encrypt(bytes);
    const pieces = keySource(envelope.key, symbols.encode);
    let checksum = 0;
    for (const byte of bytes) checksum = (checksum * 31 + byte) % 4294967296;
    const values = ['ciphertext', 'nonce', 'tag'].map(name => symbols.encode(envelope[name]));
    chunks.push(`function()
${pieces.declarations.slice(0, 3).join('\n')}
local ciphertext=${values[0]}
${pieces.declarations.slice(3, 7).join('\n')}
local nonce=${values[1]}
${pieces.declarations.slice(7, 10).join('\n')}
local tag=${values[2]}
${pieces.declarations.slice(10).join('\n')}
${pieces.assemble}
local plaintext=decrypt(ciphertext,reconstructedKey,nonce,tag)
reconstructedKey=nil
${config.antiTamper ? `local sum=0 for i=1,#plaintext do sum=(sum*31+string.byte(plaintext,i))%4294967296 end if sum~=${checksum} then error("Integrity check failed",0) end` : ''}
return plaintext
end`);
    return chunks.length;
  }
  const runtime = fs.readFileSync(path.join(root, 'runtime/vm.lua'), 'utf8');
  const adapter = `local api=(function() ${runtime} end)()
return {function()
local s=api.luau_newsettings()
s.allowProxyErrors=true
s.errorHandling=false
s.vectorSize=3
if Vector3 then s.vectorCtor=Vector3.new elseif vector then s.vectorCtor=vector.create end
return s
end,api.luau_load}`;
  const needsEngine = !hybrid || hybrid.regions.length > 0;
  const engineSource = needsEngine ? transform(config.renameVM ? obscureFields(adapter) : adapter) : '';
  const engineID = needsEngine && config.hideVM ? seal(Buffer.from(engineSource)) : null;
  const payloadID = seal(bytecode);
  // Native source fallback keeps Luau semantics on hosts exposing loadstring but
  // not a bytecode embedding API. Both representations are authenticated.
  const nativeSourceID = hybrid ? seal(Buffer.from(hybrid.native, 'utf8')) : null;
  const regionIDs = hybrid ? hybrid.regions.map(region => seal(compile(region))) : [];
  const antiHook = config.antiHook ? `local references={string.byte,buffer.readu32,buffer.writeu8,bit32.bxor,bit32.lrotate,pcall,type}
if debug and debug.info then for _,fn in references do if debug.info(fn,"s")~="[C]" then error("Runtime hook detected",0) end end end
if string.byte("AZ",2)~=90 or bit32.bxor(85,170)~=255 or bit32.lrotate(1,8)~=256 then error("Runtime check failed",0) end` : '';
  const engineFactory = config.hideVM ? `local loader=environment[${luaStr(Buffer.from('loadstring'))}]
if type(loader)~="function" then error("Hidden VM requires source loadstring; use hideVM=false on restricted hosts",0) end
local factory,message=loader(chunks[${engineID}]())
if type(factory)~="function" then error(message or "VM load failed",0) end
setfenv(factory,environment)
engine=factory()` : `engine=(function() ${engineSource} end)()`;
  let body = `${antiHook}
local environment=getfenv()
local chunks={${chunks.join(',')}}
`;
  if (needsEngine) body += `local engine,settings
local function interpret(bytes,env)
if not engine then
${engineFactory}
settings=engine[1]()
end
return engine[2](bytes,env,settings)
end
`;
  if (hybrid) {
    body += `local nativeLoader=environment[${luaStr(Buffer.from('__xor_loadbytecode'))}]
local sourceLoader=environment[${luaStr(Buffer.from('loadstring'))}]
if type(nativeLoader)~="function" and type(sourceLoader)~="function" then error("Hybrid requires source loadstring or __xor_loadbytecode(bytes, environment)",0) end
`;
    if (regionIDs.length) body += `local nativeEnvironment=setmetatable({},{__index=environment,__newindex=environment})
local sensitive={}
nativeEnvironment.__xor_bridge=function(index,...)
local fn=sensitive[index]
if type(fn)~="function" then error("Invalid sensitive region",0) end
return fn(...)
end
${regionIDs.map((id, i) => `sensitive[${i + 1}]=interpret(chunks[${id}](),nativeEnvironment)`).join('\n')}
`;
    else body += 'local nativeEnvironment=environment\n';
    body += `local entry,message
if type(nativeLoader)=="function" then
entry,message=nativeLoader(chunks[${payloadID}](),nativeEnvironment)
else
entry,message=sourceLoader(chunks[${nativeSourceID}]())
if type(entry)=="function" then setfenv(entry,nativeEnvironment) end
end
if type(entry)~="function" then error(message or "Native load failed",0) end
return entry(...)`;
  } else body += `local entry=interpret(chunks[${payloadID}](),environment)
return entry(...)`;
  const literals = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g;
  function maskLiterals(text) {
    return text.replace(literals, token => {
      const content = token.slice(1, -1).replace(/\\(\d{1,3})/g, (_, n) => String.fromCharCode(Number(n))).replace(/\\0/g, '\0');
      return ' (' + symbols.encode(Buffer.from(content, 'latin1')) + ') ';
    });
  }
  const wrapper = `return (function(...)\n${symbols.decoder}\nlocal decrypt=(function() ${maskLiterals(decoder)} end)()\n${maskLiterals(body)}\nend)(...)`;
  const code = transform(wrapper);
  if (/[\r\n]/.test(code)) throw new Error('Single-line output validation failed.');
  compile(code);
  return code;
}
module.exports = { obfuscate };
