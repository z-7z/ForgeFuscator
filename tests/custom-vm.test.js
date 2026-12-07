const test = require('node:test');
const assert = require('node:assert/strict');
const rng = require('../server/core/rng');
const { compileVmProgram, buildProfile, serializeProgram, emitVmSource, OPS } = require('../server/core/custom-vm');
test('VM compiler compiles assignments, arithmetic and print', () => {
  const program = compileVmProgram('local x=2;print(x*3+1)');
  assert.ok(program);
  assert.ok(program.ops.length >= 5);
  assert.equal(program.ops.at(-1).op, 'HALT');
  assert.ok(program.ops.some(o => o.op === 'PUSH_NUMBER'));
  assert.ok(program.ops.some(o => o.op === 'STORE_VAR'));
  assert.ok(program.ops.some(o => o.op === 'MUL'));
});
test('VM compiler rejects unsupported sources', () => {
  // v3.13.20 made table constructors a supported subset member
  assert.notEqual(compileVmProgram('local t={1,2}'), null);
  // v3.13.37 made plain multi-assign (up to 8 names) a supported subset member
  assert.notEqual(compileVmProgram('local a, b = 1, 2'), null);
  // more than 8 names is still outside the subset
  assert.equal(compileVmProgram('local a,b,c,d,e,f,g,h,i = 1,2,3,4,5,6,7,8,9'), null);
  // v3.13.22 made generic for a supported subset member
  assert.notEqual(compileVmProgram('for k,v in pairs(t) do end'), null);
  // four loop variables are still outside the subset
  assert.equal(compileVmProgram('for a,b,c,d in pairs(t) do end'), null);
  // v3.13.23 made repeat...until a supported subset member
  assert.notEqual(compileVmProgram('repeat print(1) until x'), null);
  // repeat without a terminating until is still outside the subset
  assert.equal(compileVmProgram('repeat print(1)'), null);
  // v3.13.24 made method definitions a supported subset member
  assert.notEqual(compileVmProgram('local t = {}\nfunction t:m() print(1) end'), null);
  // a double-colon chain is still outside the subset
  assert.equal(compileVmProgram('function t:a:b() print(1) end'), null);
  // v3.13.42.1: closures capture parent locals (live upvalues) instead of being rejected
  const capProgram = compileVmProgram('local x=1 local function f() return x end');
  assert.notEqual(capProgram, null);
  assert.equal(capProgram.functions.length, 1);
  assert.deepEqual(capProgram.functions[0].captures, [{ name: 'x', idx: 1 }]);
  assert.equal(compileVmProgram('x'.repeat(32769)), null);
  assert.equal(compileVmProgram(''), null);
});
test('VM profile is seed-reproducible and diverges across seeds', () => {
  rng.setBuildSeed('vm-repro');
  const program = compileVmProgram('local x=2;print(x*3+1)');
  const p1 = buildProfile(rng);
  const src1 = serializeProgram(program, p1);
  const emit1 = emitVmSource(src1, p1, program.varCount);
  rng.clearBuildSeed();
  rng.setBuildSeed('vm-repro');
  const p2 = buildProfile(rng);
  const src2 = serializeProgram(compileVmProgram('local x=2;print(x*3+1)'), p2);
  const emit2 = emitVmSource(src2, p2, 1);
  rng.clearBuildSeed();
  assert.deepEqual(p1, p2);
  assert.equal(src1.toString('hex'), src2.toString('hex'));
  assert.equal(emit1, emit2);
  assert.equal(new Set(Object.values(p1.opcode)).size, OPS.length);
  rng.setBuildSeed('vm-other');
  const p3 = buildProfile(rng);
  rng.clearBuildSeed();
  assert.notDeepEqual(p1.opcode, p3.opcode);
});
test('VM profile stays CSPRNG without a seed', () => {
  rng.clearBuildSeed();
  const a = buildProfile(rng);
  const b = buildProfile(rng);
  assert.notDeepEqual(a.opcode, b.opcode);
  assert.ok(a.decoys.length >= 6 && a.decoys.length <= 15);
  assert.ok(a.mask >= 1 && a.mask <= 255);
});
test('VM emitted interpreter is single-line Luau source', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('print("vm")');
  const profile = buildProfile(rng);
  const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount);
  assert.ok(!source.includes('\n'));
  assert.ok(source.includes('while true do'));
  assert.ok(source.includes('bit32.bxor'));
});
test('VM encoding uses a rolling per-byte mask (v3.13.5)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(rng);
  const bytes = serializeProgram(program, profile);
  assert.ok(profile.maskSeed >= 0 && profile.maskSeed <= 4294967295);
  let state = profile.maskSeed >>> 0;
  let mstate = (profile.morphSeed || 0) >>> 0;
  // v3.13.38 (ARX stream): decode = rotate left, subtract the mask byte,
  // then xor the morph byte - the exact inverse of serializeProgram.
  const rotA = profile.rotA || 5;
  const decoded = Array.from(bytes, b => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; mstate = (Math.imul(mstate, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0; const t2 = ((b << rotA) | (b >>> (8 - rotA))) & 255; const u = (t2 - (state & 255)) % 256; return (u ^ (mstate & 255)) & 255; });
  assert.equal(decoded[0], profile.opcode.PUSH_NUMBER);
  assert.equal(decoded[1], 1);
  assert.equal(decoded[2], 50);
});

test('VM interpreters advance the rolling mask per byte', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('print("vm")');
  const profile1 = buildProfile(rng);
  const plain = emitVmSource(serializeProgram(program, profile1), profile1, program.varCount, false, program.globals);
  assert.ok(plain.includes('%4294967296'));
  assert.ok(plain.includes('bit32.band('));
  const profile2 = buildProfile(rng);
  const guarded = emitVmSource(serializeProgram(program, profile2), profile2, program.varCount, true, program.globals);
  assert.ok(guarded.includes('%4294967296'));
  assert.ok(guarded.includes('bit32.band('));
});

test('VM non-traceResistant interpreter runs with the rolling mask', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  rng.clearBuildSeed();
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(rng);
  const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, false, program.globals);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-mask-test-'));
  try {
    const file = path.join(dir, 'run.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(result.stdout.trim(), '42');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('VM compiler supports globals and property chains (v3.13.7)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('workspace.Humanoid.WalkSpeed = 16 local a = workspace.Humanoid.WalkSpeed print(a)');
  assert.ok(program);
  assert.ok(program.ops.some(o => o.op === 'GET_GLOBAL'));
  assert.ok(program.ops.some(o => o.op === 'GET_PROP'));
  assert.ok(program.ops.some(o => o.op === 'SET_PROP'));
  assert.deepEqual(program.globals, ['workspace', 'print']);
  const profile = buildProfile(rng);
  const bytes = serializeProgram(program, profile);
  let state = profile.maskSeed >>> 0;
  let mstate = (profile.morphSeed || 0) >>> 0;
  // v3.13.38 (ARX stream): decode = rotate left, subtract the mask byte,
  // then xor the morph byte - the exact inverse of serializeProgram.
  const rotA = profile.rotA || 5;
  const decoded = Array.from(bytes, b => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; mstate = (Math.imul(mstate, profile.morphA || 1664527) + (profile.morphC || 0)) >>> 0; const t2 = ((b << rotA) | (b >>> (8 - rotA))) & 255; const u = (t2 - (state & 255)) % 256; return (u ^ (mstate & 255)) & 255; });
  assert.equal(decoded[0], profile.opcode.GET_GLOBAL);
  assert.equal(decoded[1], 1);
});

test('VM globals and properties run in luau without getfenv (v3.13.7)', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  for (const tr of [false, true]) {
    rng.clearBuildSeed();
    const program = compileVmProgram('holder.box.value = 21 local a = holder.box.value local b = a * 2 print(b) print(holder.box.value)');
    const profile = buildProfile(rng);
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals);
    assert.ok(!source.includes('getfenv'));
    assert.ok(!source.includes('_G'));
    assert.ok(source.includes('[1]=holder'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-prop-test-'));
    try {
      const file = path.join(dir, 'run.luau');
      fs.writeFileSync(file, 'holder={box={value=0}}\n' + source);
      const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.equal(result.stdout.trim(), '42\n21');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});

test('VM compiler supports calls and method calls (v3.13.8)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local m = math.max(3,4) print(m) workspace.Part:WaitForChild("Door"):Destroy()');
  assert.ok(program);
  assert.ok(program.ops.some(o => o.op === 'CALL'));
  assert.ok(program.ops.some(o => o.op === 'CALL_METHOD'));
  assert.ok(program.ops.some(o => o.op === 'DUP'));
  assert.ok(program.ops.some(o => o.op === 'POP'));
  assert.deepEqual(program.globals, ['math', 'print', 'workspace']);
});

test('VM calls run in luau, plain and trace-resistant (v3.13.8)', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  for (const tr of [false, true]) {
    rng.clearBuildSeed();
    const program = compileVmProgram('local m = math.max(3,4) print(m) holder:inc(2) local d = holder.box:mul(3) print(d) print(math.floor(2.7))');
    const profile = buildProfile(rng);
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals);
    assert.ok(source.includes('table.unpack'));
    assert.ok(!source.includes('getfenv'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-call-test-'));
    try {
      const file = path.join(dir, 'run.luau');
      fs.writeFileSync(file, 'holder={box={value=20},inc=function(s,x) s.box.value=s.box.value+x end}\nholder.box.mul=function(s,x) return s.value*x end\n' + source);
      const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.equal(result.stdout.trim(), '4\n66\n2');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});

test('VM compiler supports control flow (v3.13.9)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local s=0 for i=1,5 do s=s+i end if s==15 then print(s) elseif s>10 then print("m") else print("x") end while s>0 do s=s-20 break end');
  assert.ok(program);
  assert.ok(program.ops.some(o => o.op === 'JMP'));
  assert.ok(program.ops.some(o => o.op === 'JMP_IF_FALSE'));
  assert.ok(program.ops.some(o => o.op === 'EQ'));
  assert.ok(program.ops.some(o => o.op === 'AND'));
  assert.ok(program.ops.some(o => o.op === 'OR'));
});

test('VM control flow runs in luau, plain and trace-resistant (v3.13.9)', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  for (const tr of [false, true]) {
    rng.clearBuildSeed();
    const program = compileVmProgram('local s=0 for i=1,5 do s=s+i end if s==16 then print("x") elseif s==15 then print("big") else print("small") end local k=0 while true do if k>=4 then break end k=k+1 end print(k) if not nil then print("n") end for i=3,1,-1 do k=k+i end print(k)');
    const profile = buildProfile(rng);
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals);
    assert.ok(!source.includes('getfenv'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-flow-test-'));
    try {
      const file = path.join(dir, 'run.luau');
      fs.writeFileSync(file, source);
      const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.equal(result.stdout.trim(), 'big\n4\nn\n10');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});

test('VM compiler supports function bodies (v3.13.10)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local function add(a,b) return a+b end local r = add(2,3) print(r)');
  assert.ok(program);
  assert.ok(program.ops.some(o => o.op === 'MAKE_FUNCTION'));
  assert.equal(program.functions.length, 1);
  assert.equal(program.functions[0].params, 2);
  assert.ok(program.functions[0].program.ops.some(o => o.op === 'RETURN'));
});

test('VM functions run in luau, plain and trace-resistant (v3.13.10)', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  for (const tr of [false, true]) {
    rng.clearBuildSeed();
    const program = compileVmProgram('local function add(a,b) local s=a+b if s>10 then return s end return s*2 end local function fact(n) if n<=1 then return 1 end return n*fact(n-1) end local function setv(v) holder.box.value=v end local function apply(fn) fn(42) end apply(setv) print(add(2,3)) print(fact(5)) print(holder.box.value) local function outer(a) local function inner(b) return b*2 end return inner(a) end print(outer(21))');
    const profile = buildProfile(rng);
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr, program.globals, program.functions);
    assert.ok(!source.includes('getfenv'));
    assert.ok(source.includes('table.pack'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-fn-test-'));
    try {
      const file = path.join(dir, 'run.luau');
      fs.writeFileSync(file, 'holder={box={value=0}}\n' + source);
      const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.equal(result.stdout.trim(), '10\n120\n42\n42');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});


test('VM bytecode ships scattered with decoys, never one blob (v3.13.15)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local s=0 for i=1,40 do s=s+i end print(s)');
  const profile = buildProfile(rng);
  const bytes = serializeProgram(program, profile);
  assert.ok(bytes.length > 40);
  for (const tr of [false, true]) {
    const source = emitVmSource(Buffer.from(bytes), profile, program.varCount, tr);
    assert.ok(!source.includes('\n'));
    const lits = source.match(/"(?:\\\d{3})+"/g) || [];
    assert.ok(lits.length >= 3, 'expected real pieces plus decoy pieces');
    // v3.13.21: decoy pieces can exceed the program length, so a raw length
    // ceiling was flaky. The real guarantee is that the fully escaped program
    // never ships as a single literal.
    const whole = '"' + Array.from(bytes, (b) => '\\' + String(b).padStart(3, '0')).join('') + '"';
    assert.ok(!lits.includes(whole), 'the whole program must never ship as one literal');
    // v3.13.30: pieces are read byte-by-byte directly from the shuffled
    // scatter table (per-piece affine mask + the rolling mask applied per
    // read), so the masked program never materializes as one contiguous
    // string in memory.
    assert.ok(!source.includes('table.concat('), 'the program must never be reassembled into one contiguous string');
  }
});

test('VM scatter layout is seed-reproducible and runs correctly (v3.13.15)', () => {
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { tool } = require('../server/core/tools');
  const source = 'local x=2;print(x*3+1)';
  const build = (seed) => {
    rng.setBuildSeed(seed);
    const program = compileVmProgram(source);
    const profile = buildProfile(rng);
    const emitted = emitVmSource(serializeProgram(program, profile), profile, program.varCount, true, program.globals);
    rng.clearBuildSeed();
    return emitted;
  };
  const first = build('scatter-a');
  assert.notEqual(first, build('scatter-b'), 'different seeds must scatter differently');
  assert.equal(first, build('scatter-a'), 'same seed must replay the scatter layout');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-scatter-test-'));
  try {
    const file = path.join(dir, 'run.luau');
    fs.writeFileSync(file, first);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(result.stdout.trim(), '7');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});


test('VM rolling-mask seed is computed by a per-build runtime circuit (v3.13.16)', () => {
  rng.clearBuildSeed();
  const program = compileVmProgram('local x=2;print(x*3+1)');
  const profile = buildProfile(rng);
  assert.ok(profile.maskCircuit, 'profile must carry a mask circuit');
  assert.ok(profile.maskCircuit.steps.length >= 6);
  let v = profile.maskCircuit.start;
  for (const s of profile.maskCircuit.steps) {
    if (s.op === 'add') v = (v + s.c) >>> 0;
    else if (s.op === 'xor') v = (v ^ s.c) >>> 0;
    else v = ((v << s.r) | (v >>> (32 - s.r))) >>> 0;
  }
  assert.equal(v, profile.maskSeed, 'build-time circuit evaluation must match the stored seed');
  for (const tr of [false, true]) {
    const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, tr);
    assert.ok(source.includes('bit32.bxor(') || source.includes('bit32.lshift('), 'runtime circuit must be present');
  }
});

