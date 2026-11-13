const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { tool } = require('../server/core/tools');
const fixtures = [
  ['captured-upvalues-after-return', 'local function outer() local n=3; return function(x) n+=x;return n end end;local f=outer();print(f(2),f(4))', '5\t9\n'],
  ['nested-interpolation', 'local t={n=7};print(`a{`b{t.n}`}c`)', 'ab7c\n'],
  ['generic-type-packs', 'type Fn<T...> = (T...)->T...;local function forward<T...>(...:T...):T... return ... end;local a,b,c=forward(1,nil,3);print(a,b,c)', '1\tnil\t3\n'],
  ['iterator-nil-holes', 'local function iter(_,i) i+=1;if i<=3 then return i,nil,i*2 end end;local total=0;for i,a,b in iter,nil,0 do assert(a==nil);total+=b end;print(total)', '12\n'],
  ['yield-through-protected-call', 'local co=coroutine.create(function() local ok,n=pcall(function()return coroutine.yield(7)end);print(ok,n)end);print(coroutine.resume(co));print(coroutine.resume(co,9))', 'true\t7\ntrue\t9\ntrue\n'],
  ['metamethod-arithmetic-and-concat', 'local mt={__add=function(a,b)return a.n+b.n end,__len=function()return 12 end,__concat=function()return "joined"end};local a=setmetatable({n=4},mt);print(a+a,#a,a..a)', '8\t12\tjoined\n'],
  ['table-freeze-clone', 'local a=table.freeze({x=8});local b=table.clone(a);b.x+=1;print(table.isfrozen(a),table.isfrozen(b),a.x,b.x)', 'true\tfalse\t8\t9\n'],
  ['environment-write-through', 'getfenv().compatMarker=14;print(compatMarker);compatMarker=nil', '14\n'],
  ['errors-preserve-object-identity', 'local e={id=7};local ok,value=pcall(function()error(e)end);print(ok,rawequal(e,value),value.id)', 'false\ttrue\t7\n'],
];
function run(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compatibility-'));
  try {
    const file = path.join(dir, 'test.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
for (const [name, source, expected] of fixtures) {
  for (const [mode, options] of [['hidden', {}], ['embedded', {hideVM:false}], ['hybrid', {hybrid:true}]]) {
    test(`${name}: ${mode}`, () => {
      assert.equal(run(source), expected);
      assert.equal(run(obfuscate(source, options)), expected);
    });
  }
}
test('Hybrid source fallback bridges VM regions and preserves nil returns', () => {
  const source='--!xor-vm secret\nlocal n=...\nreturn nil,n*3,"ok"\n--!xor-end\nlocal a,b,c=secret(11);print(a,b,c)';
  assert.equal(run(obfuscate(source,{hybrid:true})), 'nil\t33\tok\n');
});
test('Hybrid native host adapter can run without source loadstring when VM is embedded', () => {
  const { compile }=require('../index');
  const { luaStr }=require('../server/core/serializer');
  const { splitHybrid }=require('../server/core/hybrid');
  const source='--!xor-vm sensitive\nreturn (...) + 4\n--!xor-end\nprint(sensitive(8))';
  const native=splitHybrid(source).native;
  // v3.13.41: chunk bytecode ships with remapped opcodes, so it no longer
  // equals plain compile() output by design; the remap preserves the chunk
  // length, which still proves the engine received the compiled chunk and
  // not the source.
  const chunkLen=compile(native).length;
  const fixture=`local original=loadstring;getfenv().__xor_loadbytecode=function(bytes,env) assert(#bytes==${chunkLen});local f=assert(original(${luaStr(Buffer.from(native))}));setfenv(f,env);return f end;getfenv().loadstring=false;`;
  assert.equal(run(fixture+obfuscate(source,{hybrid:true,hideVM:false})), '12\n');
});
test('Hybrid preserves module varargs and nil return positions', () => {
  const output=obfuscate('local n=select("#",...);return n,...',{hybrid:true});
  assert.equal(run('local function f(...) '+output+' end;local t=table.pack(f(1,nil,3));print(t.n,t[1],t[2],t[3],t[4])'), '4\t3\t1\tnil\t3\n');
});
test('VM errors do not add an engine-branded diagnostic', () => {
  const output=obfuscate('local ok,msg=pcall(function()error("custom-error",0)end);print(ok,msg)');
  assert.equal(run(output), 'false\tcustom-error\n');
});
