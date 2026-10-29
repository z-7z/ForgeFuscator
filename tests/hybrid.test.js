const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate, compile } = require('../index');
const { luaStr } = require('../server/core/serializer');
const { splitHybrid } = require('../server/core/hybrid');
const { normalizeOptions } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hybrid-test-'));
  try {
    const input = path.join(dir, 'test.luau');
    fs.writeFileSync(input, source);
    const result = spawnSync(tool('luau'), [input], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
test('hidden VM is default; native hybrid is opt-in', () => {
  assert.equal(normalizeOptions().hideVM, true);
  assert.equal(normalizeOptions().hybrid, false);
});
test('sensitive regions become explicit VM bridges', () => {
  const parsed = splitHybrid('--!xor-vm secret\nlocal x=...\nreturn x*3\n--!xor-end\nprint(secret(7))');
  assert.equal(parsed.regions.length, 1);
  assert.match(parsed.native, /local function secret\(\.\.\.\) return __xor_bridge\(1,\.\.\.\) end/);
  assert.ok(!parsed.native.includes('return x*3'));
});
test('strings and long comments cannot declare regions', () => {
  const source = 'local x=[=[\n--!xor-vm fake\n--!xor-end\n]=]\n--[[\n--!xor-vm ignored\n--!xor-end\n]]\nreturn x';
  assert.deepEqual(splitHybrid(source), { native: source, regions: [] });
});
test('malformed and duplicate boundaries fail closed', () => {
  for (const source of ['--!xor-end', '--!xor-vm a\nreturn 1', '--!xor-vm a\n--!xor-vm b', '--!xor-vm a\n--!xor-end', '--!xor-vm a\nreturn 1\n--!xor-end\n--!xor-vm a\nreturn 2\n--!xor-end']) assert.throws(() => splitHybrid(source));
});
test('restricted hosts fail explicitly in hidden mode', () => {
  const output = obfuscate('print("should-not-run")');
  const result = run('local env=getfenv();setfenv(1,setmetatable({loadstring=false},{__index=env}));' + output);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Hidden VM requires/);
});
test('explicit compatibility mode needs no loadstring', () => {
  const result = run('local env=getfenv();setfenv(1,setmetatable({loadstring=false},{__index=env}));' + obfuscate('print(19)', { hideVM: false }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '19\n');
});
test('hidden engine is loaded only at runtime and leaves no dispatch source', () => {
  const output = obfuscate('print("private-sentinel")');
  for (const marker of ['luau_load', 'GETGLOBAL', 'FORNLOOP', 'private-sentinel', 'LUAU-VM:3']) assert.ok(!output.includes(marker), marker);
  const result = run('local original=loadstring;local count=0;getfenv().loadstring=function(s) count+=1;return original(s) end;local function f(...) ' + output + ' end;f();print(count)');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'private-sentinel\n1\n');
});
test('hybrid executes natively with source loadstring without a bytecode adapter', () => {
  const result = run(obfuscate('print("native-hybrid")', { hybrid: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'native-hybrid\n');
});
test('hybrid without either native loading API fails explicitly', () => {
  const output = obfuscate('print("should-not-run")', { hybrid: true });
  const result = run('local env=getfenv();setfenv(1,setmetatable({loadstring=false,__xor_loadbytecode=false},{__index=env}));' + output);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Hybrid requires/);
});
test('hybrid bridge preserves arguments, closures and nil return positions with a host adapter', () => {
  const source = '--!xor-vm secret\nlocal value=...\nreturn nil,value*3,"ok"\n--!xor-end\nlocal sum=0\nfor i=1,10 do sum+=i end\nlocal a,b,c=secret(sum)\nprint(a,b,c)';
  const { native } = splitHybrid(source);
  // Contract fixture: compares actual emitted native bytecode, but uses source
  // loadstring because the standalone Luau CLI does not expose luau_load.
  // This is NOT a verification or benchmark of a native embedding API.
  const fixture = `local original=loadstring
getfenv().__xor_loadbytecode=function(bytes,env)
assert(bytes==${luaStr(compile(native))})
local fn=assert(original(${luaStr(Buffer.from(native))}))
setfenv(fn,env)
return fn
end\n`;
  const result = run(fixture + obfuscate(source, { hybrid: true }));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'nil\t165\tok\n');
});
