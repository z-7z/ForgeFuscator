// Optional checks are diagnostic hardening, not a trust boundary on a hostile host.
// v3.13.2: verifyRuntime() keeps covering wrapped environment functions; the
// one-time gethook probe at bootstrap catches a debug hook installed BEFORE
// the script runs (sandbox loggers/dumpers set one up before execution) while
// never firing against a payload that legitimately uses debug.sethook later.
function runtimeGuards() {
  return `local guardType,guardError,guardPcall=type,error,pcall
local guardByte,guardXor,guardRotate=string.byte,bit32.bxor,bit32.lrotate
local guardCreate,guardWrite,guardRead=buffer.create,buffer.writeu32,buffer.readu32
local guardChanged,guardHook,guardFailed="Runtime reference changed","Runtime hook detected","Runtime check failed"
local guardInfo=debug and debug.info
local guardHookRead=debug and debug.gethook
local references={string.byte,string.char,string.sub,string.rep,buffer.create,buffer.readu32,buffer.writeu32,buffer.writeu8,buffer.tostring,buffer.fill,bit32.bxor,bit32.band,bit32.bor,bit32.lrotate,table.clone,table.create,table.unpack,math.floor,pcall,type,getfenv,setfenv}
local function verifyRuntime()
local current={string.byte,string.char,string.sub,string.rep,buffer.create,buffer.readu32,buffer.writeu32,buffer.writeu8,buffer.tostring,buffer.fill,bit32.bxor,bit32.band,bit32.bor,bit32.lrotate,table.clone,table.create,table.unpack,math.floor,pcall,type,getfenv,setfenv}
for i=1,#references do
if current[i]~=references[i] then guardError(guardChanged,0) end
if guardInfo then
local ok,origin=guardPcall(guardInfo,references[i],"s")
if not ok or origin~="[C]" then guardError(guardHook,0) end
end
end
if debug and debug.info~=guardInfo then guardError(guardChanged,0) end
local b=guardCreate(4)
guardWrite(b,0,305419896)
if guardRead(b,0)~=305419896 or guardByte("AZ",2)~=90 or guardXor(85,170)~=255 or guardRotate(1,8)~=256 then guardError(guardFailed,0) end
local ok,value=guardPcall(function() return 173 end)
if not ok or value~=173 or guardType(b)~="buffer" then guardError(guardFailed,0) end
end
verifyRuntime()
if guardHookRead then
local ghok,ghfn,ghmode=guardPcall(guardHookRead)
if ghok and ghfn~=nil then guardError(guardHook,0) end
if ghok and ghfn==nil and ghmode~=nil and ghmode~="" then guardError(guardHook,0) end
end`;
}
module.exports = { runtimeGuards };
