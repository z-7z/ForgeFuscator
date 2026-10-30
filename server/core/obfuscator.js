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
const { runtimeGuards } = require('./runtime-guards');
const { root, tool } = require('./tools');
const { flatten } = require('./control-flow');
const DARKLUA_CONFIG = path.join(root, '.darklua.json');
const fields = ['luau_newsettings', 'luau_validatesettings', 'luau_deserialize', 'luau_load', 'luau_getcoverage', 'vectorCtor', 'vectorSize', 'useNativeNamecall', 'namecallHandler', 'extensions', 'callHooks', 'errorHandling', 'generalizedIteration', 'allowProxyErrors', 'useImportConstants', 'reuseClosures', 'staticEnvironment', 'decodeOp', 'breakHook', 'stepHook', 'interruptHook', 'panicHook', 'mainProto', 'protoList', 'stringList', 'typesVersion', 'opcode', 'opname', 'opmode', 'kmode', 'usesAux', 'maxstacksize', 'numparams', 'nups', 'isvararg', 'linedefined', 'debugname', 'sizecode', 'debugcode', 'sizek', 'sizep', 'lineinfoenabled', 'instructionlineinfo', 'bytecodeid', 'propertyCount', 'members', 'upvalues', 'closure', 'store', 'index', 'value'];
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const DEBUG_RUNTIME_ERRORS = process.env.OBFUSCATOR_DEBUG === '1';
const LUAU_KEYWORDS = new Set(['and', 'break', 'continue', 'do', 'else', 'elseif', 'end', 'export', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);
const LUAU_TOKEN = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\[(=*)\[[\s\S]*?\]\1\]|[A-Za-z_][A-Za-z0-9_]*/g;
const runtimeError = (code, original) => (DEBUG_RUNTIME_ERRORS ? original : `${code}: ${original}`);
let vmRuntimeSource = null;
let aeadDecoderSource = null;
function getVmRuntime() {
  if (vmRuntimeSource === null) {
    vmRuntimeSource = fs.readFileSync(path.join(root, 'runtime/vm.lua'), 'utf8').replace(
      'if K(aB)==false then if ag.allowProxyErrors then c(aB)else aB=a(aB)end end',
      'if ag.allowProxyErrors then c(aB,0) end if K(aB)==false then aB=a(aB)end'
    );
  }
  return vmRuntimeSource;
}
function getAeadDecoder() {
  if (aeadDecoderSource === null) {
    aeadDecoderSource = fs.readFileSync(path.join(root, 'runtime/aead.luau'), 'utf8').replace('"LUAU-VM:3"', 'string.char(76,85,65,85,45,86,77,58,51)');
  }
  return aeadDecoderSource;
}
function obscureFields(source) {
  const reserved = new Set(LUAU_KEYWORDS);
  for (const token of source.match(LUAU_TOKEN) || []) reserved.add(token);
  const used = new Set();
  const generateName = () => {
    for (;;) {
      let name = String.fromCharCode(97 + (randomBytes(1)[0] % 26));
      const length = 3 + (randomBytes(1)[0] % 5);
      for (let i = 1; i < length; i++) {
        const b = randomBytes(1)[0];
        name += String.fromCharCode(b % 2 === 0 ? 97 + (b % 26) : 48 + (b % 10));
      }
      if (!reserved.has(name) && !used.has(name)) {
        used.add(name);
        return name;
      }
    }
  };
  const names = new Map(fields.map(field => [field, generateName()]));
  return source.replace(LUAU_TOKEN, token => {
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
    const result = spawnSync(tool('darklua'), ['process', input, output, '--config', DARKLUA_CONFIG], { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'VM transformation failed.');
    return fs.readFileSync(output, 'utf8').trim();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function obfuscate(source, options) {
  if (typeof source !== 'string') throw new TypeError('obfuscate() expects a Luau source string.');
  const sourceBytes = Buffer.byteLength(source, 'utf8');
  if (sourceBytes > MAX_SOURCE_BYTES) throw new Error(`Source is ${sourceBytes} bytes; the maximum supported size is ${MAX_SOURCE_BYTES} bytes.`);
  const config = require('./options').normalizeOptions(options);
  // Validate without ever executing supplied code.
  const hybrid = config.hybrid ? splitHybrid(source) : null;
  let compileSource = hybrid ? hybrid.native : source;
  let bytecode;
  let controlFlowNote = null;
  if (config.controlFlow && !hybrid) {
    let flattened = null;
    try {
      flattened = flatten(source, {
        seed: randomBytes(4).readUInt32LE(0),
        junk: 2 + (randomBytes(1)[0] % 4),
        pretty: false,
      }).code;
    } catch (err) {
      controlFlowNote = `flatten rejected source: ${err && err.message ? err.message : String(err)}`;
    }
    if (flattened !== null) {
      try {
        compileSource = flattened;
        bytecode = compile(compileSource);
      } catch (err) {
        controlFlowNote = `flattened output did not compile: ${err && err.message ? err.message : String(err)}`;
        compileSource = source;
        bytecode = compile(compileSource);
      }
    } else {
      compileSource = source;
      bytecode = compile(compileSource);
    }
    if (controlFlowNote !== null && DEBUG_RUNTIME_ERRORS) console.warn(`[obfuscator] controlFlow fallback: ${controlFlowNote}`);
  } else {
    bytecode = compile(compileSource);
  }
  const embeddedDecoder = getAeadDecoder();
  const chunks = [];
  const buildID = randomBytes(16).toString('hex');
  function seal(bytes, role) {
    const symbols = createSymbols();
    const header = Buffer.from(buildID + ":" + role + ":" + chunks.length + ":" + bytes.length + ":");
    const envelope = encrypt(config.antiTamper ? Buffer.concat([header, bytes]) : bytes);
    const pieces = keySource(envelope.key, symbols.encode);
    const values = ['ciphertext', 'nonce', 'tag'].map(name => symbols.encode(envelope[name]));
    chunks.push(`function()
${symbols.decoder}
local decrypt=(function() ${embeddedDecoder} end)()
${pieces.declarations.join('\n')}
local ciphertext=${values[0]}
local nonce=${values[1]}
local tag=${values[2]}
${pieces.assemble}
local plaintext=decrypt(ciphertext,reconstructedKey,nonce,tag)
reconstructedKey=nil
${config.antiTamper ? `if #plaintext~=${header.length + bytes.length} or string.sub(plaintext,1,${header.length})~=${luaStr(header)} then error("${runtimeError('E53', 'Integrity check failed')}",0) end
plaintext=string.sub(plaintext,${header.length + 1})` : ''}
return plaintext
end`);
    return chunks.length;
  }
  // Preserve the engine's protected-call cleanup while propagating original errors.
  const runtime = getVmRuntime();
  const adapter = `local api=(function() ${runtime} end)()
return {function()
local s=api.luau_newsettings()
s.allowProxyErrors=true
s.vectorSize=3
if Vector3 then s.vectorCtor=Vector3.new elseif vector then s.vectorCtor=vector.create end
return s
end,api.luau_load}`;
  const needsEngine = !hybrid || hybrid.regions.length > 0;
  const engineSource = needsEngine ? transform(config.renameVM ? obscureFields(adapter) : adapter) : ''; 
  // Hidden mode loads authenticated encrypted source; it never embeds the dispatch loop.
  const engineID = (!hybrid || hybrid.regions.length) && config.hideVM ? seal(Buffer.from(engineSource), "engine") : null;
  const payloadID = seal(bytecode, "entry-bytecode");
  const regionIDs = hybrid ? hybrid.regions.map(region => seal(compile(region), "region")) : [];
  const sourceID = hybrid ? seal(Buffer.from(hybrid.native), "entry-source") : null;
  const antiHook = config.antiHook ? runtimeGuards() : '';
  const checkpoint = config.antiHook ? 'verifyRuntime()' : '';
  // Field names on the returned engine must match names inside encrypted source.
  const engineFactory = config.hideVM ? `local loader=environment[${luaStr(Buffer.from('loadstring'))}]
if type(loader)~="function" then error("${runtimeError('E17', 'Hidden VM requires source loadstring; use hideVM=false on restricted hosts')}",0) end
local factory,message=loader(takeChunk(${engineID ?? 0}))
${checkpoint}
if type(factory)~="function" then error(message or "${runtimeError('E21', 'VM load failed')}",0) end
setfenv(factory,environment)
engine=factory()` : `engine=(function() ${engineSource} end)()`;
  let body = `${antiHook}
local host=getfenv()
local environment=setmetatable({},{__index=host,__newindex=host})
local chunks={${chunks.join(',')}}
local function takeChunk(index)
${checkpoint}
local read=chunks[index]
if type(read)~="function" then error("${runtimeError('E42', 'Invalid envelope state')}",0) end
chunks[index]=nil
local bytes=read()
${checkpoint}
return bytes
end
local engine,settings
local function interpret(bytes,env)
if not engine then
${engineFactory}
settings=engine[1]()
end
${checkpoint}
return engine[2](bytes,env,settings)
end
`;
  if (hybrid) {
    body += `local nativeLoader=environment[${luaStr(Buffer.from('__xor_loadbytecode'))}]
local nativeEnvironment=setmetatable({},{__index=environment,__newindex=environment})
local sensitive={}
nativeEnvironment.__xor_bridge=function(index,...)
local fn=sensitive[index]
if type(fn)~="function" then error("${runtimeError('E47', 'Invalid sensitive region')}",0) end
return fn(...)
end
${regionIDs.map((id, i) => `sensitive[${i + 1}]=interpret(takeChunk(${id}),nativeEnvironment)`).join('\n')}
local entry,message
${checkpoint}
if type(nativeLoader)=="function" then
chunks[${sourceID}]=nil
entry,message=nativeLoader(takeChunk(${payloadID}),nativeEnvironment)
else
chunks[${payloadID}]=nil
local sourceLoader=environment[${luaStr(Buffer.from('loadstring'))}]
if type(sourceLoader)~="function" then error("${runtimeError('E31', 'Hybrid requires a native host adapter or source loadstring')}",0) end
entry,message=sourceLoader(takeChunk(${sourceID}))
if type(entry)=="function" then setfenv(entry,nativeEnvironment) end
end
if type(entry)~="function" then error(message or "${runtimeError('E58', 'Native code load failed')}",0) end
${checkpoint}
return entry(...)`;
  } else body += `local entry=interpret(takeChunk(${payloadID}),environment)
return entry(...)`;
  // Keep generated symbol calls independent from ordinary bootstrap strings.
  // Re-encoding strings after envelope expressions are emitted would add nested
  // chain calls whose runtime order differs from the encoding order.
  const wrapper = body;
  const code = transform(wrapper);
  if (/[\r\n]/.test(code)) throw new Error('Single-line output validation failed.');
  compile(code);
  return code;
}
module.exports = { obfuscate };
