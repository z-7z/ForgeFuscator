const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { compileVmProgram } = require('../server/core/custom-vm');
const { tool } = require('../server/core/tools');

function run(code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-coverage-test-'));
  try {
    const file = path.join(dir, 'artifact.luau');
    fs.writeFileSync(file, code);
    return spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 120000 });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// v3.13.19: the supported-subset ceiling is 32KB (was 2048), so real scripts
// enter the Random VM instead of silently falling back to the plain pipeline.
// 140 generated lines land the fixture safely above 6KB inside the window.
function bigSupportedSource(lines = 140) {
  const parts = [];
  parts.push('local total = 0');
  for (let i = 0; i < lines; i++) {
    parts.push('local a' + i + ' = ' + i + ' * 2');
    parts.push('total = total + a' + i);
    if (i % 10 === 0) parts.push('if a' + i + ' > 5 then print("seg' + i + '") end');
    if (i % 25 === 0) parts.push('for j = 1, 3 do total = total + j end');
  }
  parts.push('local function double(x) return x * 2 end');
  parts.push('total = double(total)');
  parts.push('print("sum:", total)');
  return parts.join('\n');
}

test('compileVmProgram accepts a 6KB supported source (was capped at 2048)', () => {
  const source = bigSupportedSource();
  assert.ok(source.length > 6000 && source.length <= 32768, 'fixture should be in the new window');
  const program = compileVmProgram(source);
  assert.notEqual(program, null, 'source inside the supported subset must compile');
});

test('randomVM build of a 6KB source runs correctly', () => {
  const source = bigSupportedSource();
  const code = obfuscate(source, { randomVM: true, seed: 'vm-cov-1' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 800));
  assert.ok((result.stdout || '').includes('sum:'), result.stdout);
});

test('randomVM 6KB build is deterministic under seed', () => {
  const source = bigSupportedSource();
  const a = obfuscate(source, { randomVM: true, seed: 'vm-cov-det' });
  const b = obfuscate(source, { randomVM: true, seed: 'vm-cov-det' });
  assert.equal(a, b);
});

test('string literal over 255 bytes falls back instead of throwing', () => {
  const source = 'local s = "' + 'x'.repeat(300) + '" print(s)';
  assert.equal(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, seed: 'vm-cov-2' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 500));
  assert.ok((result.stdout || '').includes('x'.repeat(50)), result.stdout);
});

test('source with more than 250 variables falls back and still runs', () => {
  const decls = [];
  for (let i = 0; i < 260; i++) decls.push('local v' + i + ' = ' + i);
  decls.push('print("vars-ok")');
  const source = decls.join('\n');
  assert.equal(compileVmProgram(source), null);
  const code = obfuscate(source, { randomVM: true, seed: 'vm-cov-3' });
  const result = run(code);
  assert.equal(result.status, 0, (result.stderr || result.stdout || '').slice(0, 500));
  assert.ok((result.stdout || '').includes('vars-ok'), result.stdout);
});
