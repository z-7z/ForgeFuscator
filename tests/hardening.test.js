const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const serializer = require('../server/core/serializer');
const { tool } = require('../server/core/tools');
const { obfuscate } = require('../server/core/obfuscator');
function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-'));
  try {
    const file = path.join(dir, 'run.luau');
    fs.writeFileSync(file, code);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 20000 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function alteredOutput(options, alter) {
  const original = serializer.encrypt;
  const modulePath = require.resolve('../server/core/obfuscator');
  try {
    serializer.encrypt = bytes => alter(bytes, original);
    delete require.cache[modulePath];
    return require(modulePath).obfuscate('print("executed")', options);
  } finally {
    serializer.encrypt = original;
    delete require.cache[modulePath];
  }
}
test('Anti Hook accepts the stock runtime', () => {
  const r = run(obfuscate('print(42)', { antiHook: true }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '42\n');
});
test('Anti Hook works when optional debug.info is absent', () => {
  const r = run('local env=getfenv();setfenv(1,setmetatable({debug=false},{__index=env}));'+obfuscate('print(42)', { antiHook: true }));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '42\n');
});
test('Anti Hook rejects a Lua replacement before executing payload', () => {
  const prefix='local env=getfenv();local s=table.clone(string);local original=s.byte;s.byte=function(...) return original(...) end;setfenv(1,setmetatable({string=s},{__index=env}));';
  const r = run(prefix+obfuscate('print("executed")', { antiHook: true }));
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /Runtime hook detected/);
});
test('Anti Hook detects reference changes during engine loading', () => {
  const prefix='local env=getfenv();local s=table.clone(string);local loader=loadstring;local custom=setmetatable({string=s},{__index=env});custom.loadstring=function(code) s.byte=function()return 0 end;return loader(code) end;setfenv(1,custom);';
  const r=run(prefix+obfuscate('print("executed")',{antiHook:true}));
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/Runtime reference changed/);
});
test('AEAD stays mandatory with Anti Tamper disabled', () => {
  const output=alteredOutput({antiTamper:false},(bytes,encrypt)=>{
    const e=encrypt(bytes);e.tag[0]^=1;return e;
  });
  const r=run(output);
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/Authentication failed/);
});
test('Anti Tamper rejects authenticated data with the wrong payload role', () => {
  const output=alteredOutput({},(bytes,encrypt)=>encrypt(Buffer.from(bytes.toString().replace(':entry-bytecode:',':wrong-payload!:'))));
  const r=run(output);
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/Integrity check failed/);
});
test('Anti Tamper rejects authenticated truncation', () => {
  const output=alteredOutput({},(bytes,encrypt)=>encrypt(bytes.includes(Buffer.from(':entry-bytecode:'))?bytes.subarray(0,-1):bytes));
  const r=run(output);
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/Integrity check failed/);
});
test('Hybrid without regions loads no VM engine', () => {
  const prefix='local loader=loadstring;local count=0;getfenv().loadstring=function(s) count+=1;return loader(s) end;';
  const r=run(prefix+'local function entry(...) '+obfuscate('return 71',{hybrid:true})+' end;print(entry(),count)');
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,'71\t1\n');
});
test('Hybrid never masks a failing native adapter with source fallback', () => {
  const r=run('getfenv().__xor_loadbytecode=function()return nil,"adapter-failed" end;'+obfuscate('print("executed")',{hybrid:true}));
  assert.notEqual(r.status,0);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/adapter-failed/);
});

test('Anti Hook rejects a pre-installed debug hook when the host exposes one', () => {
  const prefix='local hooked=false;if type(debug)=="table" and type(debug.sethook)=="function" then debug.sethook(function() end,"l") hooked=true end;if not hooked then print("SKIP") return end;';
  const r=run(prefix+obfuscate('print("executed")',{antiHook:true}));
  if (r.stdout.trim()==='SKIP') return;
  assert.notEqual(r.status,0,r.stdout+r.stderr);
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/Runtime hook detected/);
});
test('Anti Hook accepts a stock runtime without any debug hook', () => {
  const r=run(obfuscate('print(42)',{antiHook:true}));
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,'42\n');
});
