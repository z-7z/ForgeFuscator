const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate, compile, RIGHTS_WATERMARK } = require('../index');
const { tool } = require('../server/core/tools');
const cases = [
  ['types-generics-interpolation-continue', 'type Pair<T> = {value:T}; local function identity<T>(value:T):T return value end; local sum:number=0; for _,n in {1,2,3,4} do if n==2 then continue end sum+=n end; local p:Pair<number> = {value=identity(sum)}; print(`sum={p.value}:{if p.value==8 then "yes" else "no"}`)', 'sum=8:yes\n'],
  ['compound-floor-division-concatenation', 'local n=19;n//=3;n*=4;n-=1;n/=2;n%=7;n^=2;local s="x";s..="y";print(n,s,19//3)', '20.25\txy\t6\n'],
  ['closures-shadowing-recursion', 'local funcs={};for i=1,3 do local x=i;funcs[i]=function() x+=1;return x end end;local function fact(n) if n<2 then return 1 end return n*fact(n-1) end;print(funcs[1](),funcs[2](),funcs[1](),fact(6))', '2\t3\t3\t720\n'],
  ['varargs-nil-multiple-returns', 'local function f(...) return select("#",...),... end;local n,a,b,c=f(1,nil,3);print(n,a,b,c);local t=table.pack(f(1,nil,3));print(t.n,t[1],t[4])', '3\t1\tnil\t3\n4\t3\t3\n'],
  ['metatables-methods-call-iter', 'local t=setmetatable({base=9},{__call=function(self,x)return self.base+x end});function t:add(x)return self.base+x end;local iter=setmetatable({},{__iter=function()return next,{a=2,b=3} end});local s=0;for _,v in iter do s+=v end;print(t(3),t:add(4),s)', '12\t13\t5\n'],
  ['long-strings-unicode-numbers', 'local s=[==[hello\nworld]==];local t="عربي\\000x";print(#s,#t,0xff,0b101,1_000,1e-3);print(s=="hello\\nworld")', '11\t10\t255\t5\t1000\t0.001\ntrue\n'],
  ['evaluation-order', 'local t={};local i=1;i,t[i]=2,20;local function twice()return 4,5 end;local a,b,c=1,twice();print(i,t[1],t[2],a,b,c)', '2\t20\tnil\t1\t4\t5\n'],
  ['repeat-while-break-short-circuit', 'local n=0;repeat local x=n+1;n=x until x==3;while true do n+=1;if n==5 then break end end;print(n,false or 7,true and 8,not nil,2^3^2)', '5\t7\t8\ttrue\t512\n'],
  ['callbacks-errors-coroutines', 'local a={3,1,2};table.sort(a,function(x,y)return x<y end);local ok,msg=pcall(function()error({id=7})end);local c=coroutine.create(function()coroutine.yield(4);return 8 end);local x,y=coroutine.resume(c);local z,w=coroutine.resume(c);print(table.concat(a,","),ok,msg.id,x,y,z,w)', '1,2,3\tfalse\t7\ttrue\t4\ttrue\t8\n'],
  ['vectors-buffers', 'local v=vector.create(1,2,3)+vector.create(2,3,4);local b=buffer.create(4);buffer.writeu32(b,0,123456);print(v.x,v.y,v.z,buffer.readu32(b,0))', '3\t5\t7\t123456\n'],
  ['casts-function-types', 'export type Fn=(number)->number;local f:Fn=function(x:number):number return x+2 end;local a:any=4;print(f(a::number))', '6\n'],
  ['module-return-value', 'local function f()return nil,3,"ok" end;return f()', ''],
  ['nil-logical-values', 'local function f(a,b) return a and b,a or b end;local x,y=f(true,nil);local p,q=f(false,nil);print(x==nil,y,p,q==nil)', 'true\ttrue\tfalse\ttrue\n']
];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'luau-tests-'));
process.on('exit', () => fs.rmSync(temp, {recursive:true,force:true}));
function run(source, name) {
  const file = path.join(temp, name + '.luau');
  fs.writeFileSync(file, source);
  const result = spawnSync(tool('luau'), [file], {encoding:'utf8',timeout:20000,maxBuffer:4*1024*1024});
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}
for (const [name,source,expected] of cases) {
  test(name, () => {
    assert.equal(run(source,name+'-original'),expected);
    const output=obfuscate(source);
    assert.equal(run(output,name+'-protected'),expected);
  });
}
test('single-line output',()=>assert.equal(/[\r\n]/.test(obfuscate('print(1)')),false));
test('original names and decoder names removed',()=>{
  const output=obfuscate('local uniqueSecretIdentifier=123; print(uniqueSecretIdentifier)');
  for (const name of ['uniqueSecretIdentifier','luau_deserialize','luau_load','decodeOp','readInstruction','multiplier','payload','secret']) assert.equal(output.includes(name),false,name);
});
test('fresh masks and field names for every build',()=>assert.notEqual(obfuscate('print(1)'),obfuscate('print(1)')));
test('rejects invalid Luau',()=>assert.throws(()=>obfuscate('local ='),/expected|Expected|Syntax/));
test('accepts official bytecode version 14',()=>assert.equal(compile('return 1')[0],14));
test('empty source is rejected',()=>assert.throws(()=>compile('  '),/nonempty/));
test('returned module preserves nil positions',()=>{
  const output=obfuscate('return nil,3,"ok"');
  const wrapped='local function module(...) '+output+' end;local t=table.pack(module());print(t.n,t[1],t[2],t[3])';
  assert.equal(run(wrapped,'returned-module'),'3\tnil\t3\tok\n');
});
test('output contains no Lua comments',()=>{
  const output=obfuscate('local n=9//2; print(n)');
  // v3.13.33: the rights watermark intentionally uses a long-bracket string
  // that darklua normalizes, so idempotency is asserted on the payload part.
  const stripped=output.startsWith(RIGHTS_WATERMARK)?output.slice(RIGHTS_WATERMARK.length):output;
  const input=path.join(temp,'comment-check.luau');
  const cleaned=path.join(temp,'comment-cleaned.luau');
  const config=path.join(temp,'comment-config.json');
  fs.writeFileSync(input,stripped);
  fs.writeFileSync(config,JSON.stringify({generator:{name:'dense',column_span:1000000000},rules:['remove_comments','remove_spaces']}));
  const result=spawnSync(tool('darklua'),['process',input,cleaned,'--config',config],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(fs.readFileSync(cleaned,'utf8'),stripped);
});
test('artifact opens with the ForgeFuscator rights watermark',()=>{
  const output=obfuscate('print(1)');
  assert.ok(output.startsWith(RIGHTS_WATERMARK),'artifact must open with the rights watermark');
  assert.equal(run(output,'rights-watermark'),'1\n');
});
