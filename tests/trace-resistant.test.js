const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, defaults } = require('../server/core/options');
const { tool } = require('../server/core/tools');

function runLuau(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-resistant-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 60000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Chunk data strings are random bytes, so any short marker (like ".cr") can
// appear inside them by coincidence. Assertions therefore run on the
// artifact with every string literal stripped away.
function stripStrings(code) {
  return code
    .replace(/\[(=*)\[[\s\S]*?\]\1\]/g, '""')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
}

test('traceResistant is off by default and included in the max level', () => {
  assert.equal(defaults.traceResistant, false);
  assert.equal(normalizeOptions({}).traceResistant, false);
  assert.equal(normalizeOptions({ protection: 'max' }).traceResistant, true);
});

test('traceResistant moves runtime state into tables', () => {
  const guarded = stripStrings(obfuscate('print("ok")', { traceResistant: true }));
  const plain = stripStrings(obfuscate('print("ok")', {}));
  // darklua renames locals (box, s) but table field names survive, so the
  // trace-resistant state machine keeps its .cr counter field while the
  // plain build stores the read counter in a bare local instead.
  assert.ok(/\.cr\b/.test(guarded), 'guarded build must keep the counter field');
  assert.ok(/[{,]cr=0\b/.test(guarded), 'counter field must initialize to zero');
  assert.ok(!/\.cr\b/.test(plain), 'plain build must not use a cr field');
});

test('traceResistant artifacts run correctly on a clean host', () => {
  const result = runLuau(obfuscate('print("ok")', { traceResistant: true }));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok((result.stdout || '').includes('ok'));
});

test('max-level build with traceResistant runs correctly', () => {
  const result = runLuau(obfuscate('print("ok")', { protection: 'max' }));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok((result.stdout || '').includes('ok'));
});

const { compileVmProgram, buildProfile, serializeProgram, emitVmSource } = require('../server/core/custom-vm');
const buildRng = require('../server/core/rng');

test('traceResistant VM keeps the interpreter state inside a single table', () => {
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  assert.notEqual(program, null);
  const profile = buildProfile(buildRng);
  const guarded = emitVmSource(serializeProgram(program, profile), profile, program.varCount, true);
  // v3.13.15/v3.13.16 added the scatter table and the mask circuit locals
  // (npz, nmv) on top of the state table and the read function; v3.13.31
  // adds the second morph circuit local, so the trace-resistant
  // interpreter declares exactly five locals.
  assert.equal((guarded.match(/local /g) || []).length, 5);
  const plainProfile = buildProfile(buildRng);
  const plain = emitVmSource(serializeProgram(program, plainProfile), plainProfile, program.varCount, false);
  assert.ok((plain.match(/local /g) || []).length > 6);
});

test('traceResistant VM program computes and prints correctly', () => {
  const program = compileVmProgram('local a=2 a=a*21 print(a)');
  const profile = buildProfile(buildRng);
  const source = emitVmSource(serializeProgram(program, profile), profile, program.varCount, true, program.globals);
  const result = runLuau(source);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trim(), '42');
});
