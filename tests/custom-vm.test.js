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
  assert.equal(compileVmProgram('local t={1,2}'), null);
  assert.equal(compileVmProgram('for i=1,3 do end'), null);
  assert.equal(compileVmProgram('print(a[1])'), null);
  assert.equal(compileVmProgram('x'.repeat(2049)), null);
  assert.equal(compileVmProgram(''), null);
});
test('VM compiler covers globals, properties, calls and method calls (v3.12)', () => {
  const program = compileVmProgram('local p=math.floor(2.5);print(("ab"):upper()..p)');
  assert.ok(program);
  assert.ok(program.ops.some(o => o.op === 'PUSH_GLOBAL'));
  assert.ok(program.ops.some(o => o.op === 'INDEX_PROP'));
  assert.ok(program.ops.some(o => o.op === 'METHOD_CALL'));
  assert.ok(program.ops.some(o => o.op === 'CALL'));
  assert.ok(program.ops.some(o => o.op === 'POP'));
  assert.ok(program.names.length > 0);
  assert.equal(compileVmProgram('coroutine.yield(1)') !== null, true);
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
  assert.ok(a.decoys.length >= 2 && a.decoys.length <= 6);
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
test('VM emitted interpreter resolves globals via literal references, not _G or getfenv (v3.12.3)', () => {
  const program = compileVmProgram('print(math.floor(2.5))');
  const profile = buildProfile(rng);
  const globals = program.ops.filter(o => o.op === 'PUSH_GLOBAL').map(o => ({ idx: o.idx, name: o.name }));
  const src = emitVmSource(serializeProgram(program, profile), profile, program.varCount, globals);
  assert.ok(!src.includes('getfenv'));
  assert.ok(!src.includes(']=_G['));
  assert.ok(src.includes('=math'));
  assert.ok(src.includes('=print'));
});
