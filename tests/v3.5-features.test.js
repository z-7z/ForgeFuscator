const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { obfuscate } = require('../index');
const { normalizeOptions, PRESETS } = require('../server/core/options');
const { tool } = require('../server/core/tools');
function run(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'v35-features-test-'));
  try {
    const file = path.join(directory, 'main.luau');
    fs.writeFileSync(file, source);
    const result = spawnSync(tool('luau'), [file], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}
function assertRuns(source, options) {
  const expected = run(source).stdout;
  const code = obfuscate(source, options);
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected);
  return code;
}
test('bogusFlow option is validated and defaults to off', () => {
  assert.equal(normalizeOptions({ bogusFlow: true }).bogusFlow, true);
  assert.equal(normalizeOptions({}).bogusFlow, false);
  assert.throws(() => normalizeOptions({ bogusFlow: 'yes' }), /boolean/);
});
test('max preset enables bogusFlow', () => {
  assert.equal(PRESETS.max.bogusFlow, true);
  assert.equal(normalizeOptions(PRESETS.max).bogusFlow, true);
});
test('bogusFlow build runs and prints the same output', () => {
  assertRuns('print("bogus-ok")', { bogusFlow: true });
});
test('bogusFlow emits dead branches in the output', () => {
  const source = 'print("size-check")';
  // Raw output length is dominated by random layout (chunk count, symbol
  // lengths, ciphertext escaping), so assert on the dead-branch markers
  // themselves: every bogusFlow branch carries an E53 error string.
  const branches = (code) => (code.match(/E53:/g) || []).length;
  const plain = obfuscate(source, {});
  const withBogus = obfuscate(source, { bogusFlow: true });
  assert.ok(branches(withBogus) >= branches(plain) + 4, 'expected extra dead branches from bogusFlow');
});
test('bogusFlow with compress and decoys still runs', () => {
  assertRuns('print("bogus-combo")', { bogusFlow: true, compress: true, decoys: true });
});
test('max preset builds and runs', () => {
  assertRuns('print("max-preset")', PRESETS.max);
});
