// Optional checks are diagnostic hardening, not a trust boundary on a hostile host.
// v3.13.2: verifyRuntime() keeps covering wrapped environment functions; the
// one-time gethook probe at bootstrap catches a debug hook installed BEFORE
// the script runs (sandbox loggers/dumpers set one up before execution) while
// never firing against a payload that legitimately uses debug.sethook later.
// v3.13.25: the guard is polymorphic per build. Identifier names and every
// probe constant (buffer word, xor/rotate operands, pcall sentinel, byte pair)
// are drawn from the build RNG, so the artifact carries no fixed numeric or
// textual fingerprint of the guard. Error messages stay stable: they are the
// user-facing contract asserted by tests. antiHook stays default off and
// forced off in robloxMode (the guard references getfenv/setfenv identifiers
// that restricted hosts reject).
const rng = require('./rng');

const LUAU_RESERVED = new Set(['and', 'break', 'continue', 'do', 'else', 'elseif', 'end', 'export', 'false', 'for', 'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);
const GUARD_GLOBALS = new Set(['debug', 'string', 'buffer', 'bit32', 'table', 'math', 'os', 'pcall', 'type', 'error', 'getfenv', 'setfenv', 'verifyRuntime']);

function runtimeGuards() {
  const used = new Set();
  const identifier = () => {
    for (;;) {
      let name = String.fromCharCode(97 + rng.randomInt(26));
      const length = 4 + rng.randomInt(5);
      for (let i = 1; i < length; i++) {
        const b = rng.randomInt(36);
        name += String.fromCharCode(b < 26 ? 97 + b : 48 + (b - 26));
      }
      if (!LUAU_RESERVED.has(name) && !GUARD_GLOBALS.has(name) && !used.has(name)) {
        used.add(name);
        return name;
      }
    }
  };
  const probeWord = rng.randomBytes(4).readUInt32LE(0);
  const xorA = 1 + rng.randomInt(254);
  const xorB = 1 + rng.randomInt(254);
  const xorC = xorA ^ xorB;
  const rotateR = 1 + rng.randomInt(31);
  const rotateExpected = 2 ** rotateR;
  const charA = String.fromCharCode(65 + rng.randomInt(26));
  const charB = String.fromCharCode(65 + rng.randomInt(26));
  const sentinel = 100 + rng.randomInt(900);
  const n = {
    type: identifier(), err: identifier(), pcall: identifier(),
    byte: identifier(), xor: identifier(), rotate: identifier(),
    create: identifier(), write: identifier(), read: identifier(),
    changed: identifier(), hook: identifier(), failed: identifier(),
    info: identifier(), hookRead: identifier(), refs: identifier(),
    current: identifier(), index: identifier(),
    ok: identifier(), origin: identifier(), buf: identifier(),
    okv: identifier(), value: identifier(),
    ghok: identifier(), ghfn: identifier(), ghmode: identifier(),
  };
  const refs = 'string.byte,string.char,string.sub,string.rep,buffer.create,buffer.readu32,buffer.writeu32,buffer.writeu8,buffer.tostring,buffer.fill,bit32.bxor,bit32.band,bit32.bor,bit32.lrotate,table.clone,table.create,table.unpack,math.floor,pcall,type,getfenv,setfenv';
  return `local ${n.type},${n.err},${n.pcall}=type,error,pcall
local ${n.byte},${n.xor},${n.rotate}=string.byte,bit32.bxor,bit32.lrotate
local ${n.create},${n.write},${n.read}=buffer.create,buffer.writeu32,buffer.readu32
local ${n.changed},${n.hook},${n.failed}="Runtime reference changed","Runtime hook detected","Runtime check failed"
local ${n.info}=debug and debug.info
local ${n.hookRead}=debug and debug.gethook
local ${n.refs}={${refs}}
local function verifyRuntime()
local ${n.current}={${refs}}
for ${n.index}=1,#${n.refs} do
if ${n.current}[${n.index}]~=${n.refs}[${n.index}] then ${n.err}(${n.changed},0) end
if ${n.info} then
local ${n.ok},${n.origin}=${n.pcall}(${n.info},${n.refs}[${n.index}],"s")
if not ${n.ok} or ${n.origin}~="[C]" then ${n.err}(${n.hook},0) end
end
end
if debug and debug.info~=${n.info} then ${n.err}(${n.changed},0) end
local ${n.buf}=${n.create}(4)
${n.write}(${n.buf},0,${probeWord})
if ${n.read}(${n.buf},0)~=${probeWord} or ${n.byte}("${charA}${charB}",2)~=${charB.charCodeAt(0)} or ${n.xor}(${xorA},${xorB})~=${xorC} or ${n.rotate}(1,${rotateR})~=${rotateExpected} then ${n.err}(${n.failed},0) end
local ${n.okv},${n.value}=${n.pcall}(function() return ${sentinel} end)
if not ${n.okv} or ${n.value}~=${sentinel} or ${n.type}(${n.buf})~="buffer" then ${n.err}(${n.failed},0) end
end
verifyRuntime()
if ${n.hookRead} then
local ${n.ghok},${n.ghfn},${n.ghmode}=${n.pcall}(${n.hookRead})
if ${n.ghok} and ${n.ghfn}~=nil then ${n.err}(${n.hook},0) end
if ${n.ghok} and ${n.ghfn}==nil and ${n.ghmode}~=nil and ${n.ghmode}~="" then ${n.err}(${n.hook},0) end
end`;
}
module.exports = { runtimeGuards };
